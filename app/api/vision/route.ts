import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const { fileBase64, imageBase64 } = await req.json();
    const dataUrl = fileBase64 || imageBase64;
    
    // Strictly use the NVIDIA API Key given in the .env file as requested
    const apiKey = process.env.NVIDIA_API_KEY;
    if (!apiKey) return NextResponse.json({ error: 'API Key missing' }, { status: 500 });
    if (!dataUrl) return NextResponse.json({ error: 'Image data missing' }, { status: 400 });

    const base64Data = dataUrl.split(',')[1];
    const mimeType = dataUrl.match(/[^:]\w+\/[\w-+\d.]+(?=;|,)/)?.[0] || 'image/jpeg';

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
