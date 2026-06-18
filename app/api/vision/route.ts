import { NextResponse } from 'next/server';
import { PDFParse } from 'pdf-parse';

export const dynamic = 'force-dynamic';

async function extractFromText(text: string, apiKey: string): Promise<string> {
  const payload = {
    model: "meta/llama-3.2-90b-vision-instruct",
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `Extract details from the following invoice/bill text. Respond in valid JSON matching this schema: {"vendorName":"name","date":"YYYY-MM-DD","number":"invoice_num","items":[{"name":"item","quantity":1,"rate":1.0,"taxRate":1.0}]}. Do not include markdown formatting or explanations.\n\nText:\n${text}`
          }
        ]
      }
    ],
    max_tokens: 2048,
    temperature: 0.1
  };

  const response = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    const errText = await response.text();
    console.error("NVIDIA API Text Extraction Failed:", errText);
    throw new Error('NVIDIA Text Extraction Failed');
  }

  const data = await response.json();
  let resultText = data.choices?.[0]?.message?.content || "{}";
  // Clean markdown packaging
  resultText = resultText.replace(/```json\n/g, '').replace(/```\n?/g, '').trim();
  return resultText;
}

export async function POST(req: Request) {
  try {
    const { fileBase64, imageBase64 } = await req.json();
    const dataUrl = fileBase64 || imageBase64;
    
    const apiKey = process.env.NVIDIA_API_KEY;
    if (!apiKey) return NextResponse.json({ error: 'API Key missing' }, { status: 500 });
    if (!dataUrl) return NextResponse.json({ error: 'File data missing' }, { status: 400 });

    const base64Data = dataUrl.split(',')[1];
    const mimeType = dataUrl.match(/[^:]\w+\/[\w-+\d.]+(?=;|,)/)?.[0] || 'image/jpeg';

    // 1. PDF Handler
    if (mimeType === 'application/pdf') {
      try {
        const pdfBuffer = Buffer.from(base64Data, 'base64');
        const parser = new PDFParse({ data: pdfBuffer });
        const pdfData = await parser.getText();
        await parser.destroy();
        const resultText = await extractFromText(pdfData.text, apiKey);
        return NextResponse.json({ result: resultText });
      } catch (e: unknown) {
        console.error("PDF Parsing/Extraction Error:", e);
        const errorMsg = e instanceof Error ? e.message : String(e);
        return NextResponse.json({ error: `PDF Processing Failed: ${errorMsg}` }, { status: 500 });
      }
    }

    // 2. CSV / Plain Text Handler
    if (mimeType === 'text/csv' || mimeType.includes('csv') || mimeType === 'application/vnd.ms-excel' || mimeType.startsWith('text/')) {
      try {
        const textContent = Buffer.from(base64Data, 'base64').toString('utf-8');
        const resultText = await extractFromText(textContent, apiKey);
        return NextResponse.json({ result: resultText });
      } catch (e: unknown) {
        console.error("CSV/Text Extraction Error:", e);
        const errorMsg = e instanceof Error ? e.message : String(e);
        return NextResponse.json({ error: `CSV Processing Failed: ${errorMsg}` }, { status: 500 });
      }
    }

    // 3. Image Handler (Vision API)
    const payload = {
      model: "meta/llama-3.2-90b-vision-instruct",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Extract details from the receipt. Respond in valid JSON matching this schema: {\"vendorName\":\"name\",\"date\":\"YYYY-MM-DD\",\"number\":\"invoice_num\",\"items\":[{\"name\":\"item\",\"quantity\":1,\"rate\":1.0,\"taxRate\":1.0}]}"
            },
            {
              type: "image_url",
              image_url: {
                url: `data:${mimeType};base64,${base64Data}`
              }
            }
          ]
        }
      ],
      max_tokens: 2048,
      temperature: 0.1
    };

    const response = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const e = await response.text();
      console.error("NVIDIA Vision API Failed:", e);
      if (response.status === 403 || response.status === 401) {
        return NextResponse.json({ error: 'PERMISSION_DENIED' }, { status: 403 });
      }
      return NextResponse.json({ error: 'Vision API Failed' }, { status: 500 });
    }

    const data = await response.json();
    let resultText = data.choices?.[0]?.message?.content || "{}";
    
    // Clean up markdown wrapping if present
    resultText = resultText.replace(/```json\n/g, '').replace(/```\n?/g, '').trim();

    return NextResponse.json({ result: resultText });
  } catch (error) {
    console.error("Vision Error:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
