import { NextResponse } from 'next/server';
import { PDFParse } from 'pdf-parse';
import Tesseract from 'tesseract.js';
import { getAIApiKey } from '@/lib/ai/config';
import { NVIDIA_CHAT_MODEL } from '@/lib/ai/reply';

export const dynamic = 'force-dynamic';


async function extractFromText(text: string, apiKey: string, mode: string = 'document'): Promise<string> {
  let systemPrompt = '';
  if (mode === 'bulk_items') {
    systemPrompt = `You are an intelligent product catalog parser.
Extract all product/inventory items listed in the document/text and respond strictly with a valid JSON object matching this schema:
{
  "items": [
    {
      "name": "Product Name",
      "type": "product",
      "salePrice": 100.0,
      "purchasePrice": 80.0,
      "taxRate": 18,
      "openingStock": 10,
      "lowStockAlertLimit": 5,
      "unit": "PCS"
    }
  ]
}
Do NOT include markdown wrapping or extra text.`;
  } else if (mode === 'item') {
    systemPrompt = `You are an intelligent OCR product scanner for shop items, product boxes, price tags, and packaging labels.
Extract item details from the text and respond strictly with a valid JSON object matching this schema:
{
  "name": "Product Name",
  "description": "Brand, model, or size details",
  "unit": "PCS",
  "salePrice": 100.0,
  "purchasePrice": 80.0,
  "taxRate": 18,
  "openingStock": 1
}
Do NOT include markdown code fences or extra text.`;
  } else {
    systemPrompt = `You are an intelligent OCR document parser for Indian shop bills, invoices, and receipts.
Parse the text extracted via OCR and respond strictly with a valid JSON object matching this schema:
{
  "vendorName": "Name of Vendor/Supplier",
  "date": "YYYY-MM-DD",
  "number": "Invoice/Bill Number",
  "items": [
    {
      "name": "Item Name",
      "quantity": 1,
      "rate": 100.0,
      "taxRate": 18.0
    }
  ]
}
Do NOT include markdown wrapping, code blocks, or extra text.`;
  }

  const payload = {
    model: NVIDIA_CHAT_MODEL,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: `Extract details from this text:\n\n${text}` }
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
  resultText = resultText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
  return resultText;
}

export async function POST(req: Request) {
  try {
    const { fileBase64, imageBase64, mode } = await req.json();
    const dataUrl = fileBase64 || imageBase64;
    const scanMode = mode || 'document'; // 'document', 'item', or 'bulk_items'
    
    const apiKey = getAIApiKey();
    if (!apiKey) {
      return NextResponse.json({ error: 'AI Vision / OCR service unconfigured. Missing NVIDIA_API_KEY.' }, { status: 503 });
    }
    if (!dataUrl) return NextResponse.json({ error: 'No image or document file data provided.' }, { status: 400 });


    const base64Data = dataUrl.split(',')[1] || dataUrl;
    const mimeType = dataUrl.match(/[^:]\w+\/[\w-+\d.]+(?=;|,)/)?.[0] || 'image/jpeg';
    const imageBuffer = Buffer.from(base64Data, 'base64');

    // 1. PDF Document Handler
    if (mimeType === 'application/pdf' || dataUrl.startsWith('data:application/pdf')) {
      try {
        const parser = new PDFParse({ data: imageBuffer });
        const pdfData = await parser.getText();
        await parser.destroy();

        if (pdfData && pdfData.text && pdfData.text.trim().length > 10) {
          const resultText = await extractFromText(pdfData.text, apiKey, scanMode);
          return NextResponse.json({ result: resultText });
        }
      } catch (e: unknown) {
        console.warn("PDF text parsing warning, falling back to OCR engine:", e);
      }
    }

    // 2. CSV / Plain Text Handler
    if (mimeType === 'text/csv' || mimeType.includes('csv') || mimeType === 'application/vnd.ms-excel' || mimeType.startsWith('text/')) {
      try {
        const textContent = imageBuffer.toString('utf-8');
        const resultText = await extractFromText(textContent, apiKey, scanMode);
        return NextResponse.json({ result: resultText });
      } catch (e: unknown) {
        console.error("CSV/Text Extraction Error:", e);
        const errorMsg = e instanceof Error ? e.message : String(e);
        return NextResponse.json({ error: `CSV Processing Failed: ${errorMsg}` }, { status: 500 });
      }
    }

    // 3. Primary Method: NVIDIA Vision Multimodal API
    try {
      let promptText = "Extract receipt and invoice details. Respond strictly in valid JSON matching schema.";
      if (scanMode === 'bulk_items') {
        promptText = "Extract all product items listed in this document/image. Respond strictly in valid JSON matching this schema: {\"items\":[{\"name\":\"Product Name\",\"type\":\"product\",\"salePrice\":100.0,\"purchasePrice\":80.0,\"taxRate\":18,\"openingStock\":10,\"lowStockAlertLimit\":5,\"unit\":\"PCS\"}]}. Do not add extra comments or markdown.";
      } else if (scanMode === 'item') {
        promptText = "Extract product item details from the packaging/label image. Respond strictly in valid JSON matching this schema: {\"name\":\"Product Name\",\"description\":\"Brand/model/size\",\"unit\":\"PCS\",\"salePrice\":100.0,\"purchasePrice\":80.0,\"taxRate\":18,\"openingStock\":1}. Do not add extra text.";
      }

      const payload = {
        model: "meta/llama-3.2-11b-vision-instruct",
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: promptText },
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

      if (response.ok) {
        const data = await response.json();
        let resultText = data.choices?.[0]?.message?.content || "{}";
        resultText = resultText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();

        if (resultText && resultText.length > 5 && resultText.includes('{')) {
          return NextResponse.json({ result: resultText });
        }
      } else {
        console.warn("NVIDIA Vision API status:", response.status, "Initiating Tesseract OCR fallback...");
      }
    } catch (visionErr) {
      console.warn("NVIDIA Vision API exception, initiating OCR fallback:", visionErr);
    }

    // 4. Fallback Method: Tesseract OCR + NVIDIA Nemotron Structuring
    try {
      const { data: { text: ocrText } } = await Tesseract.recognize(imageBuffer, 'eng');
      if (ocrText && ocrText.trim().length > 5) {
        const resultText = await extractFromText(ocrText, apiKey, scanMode);
        return NextResponse.json({ result: resultText });
      }
    } catch (ocrErr) {
      console.error("Tesseract OCR fallback failed:", ocrErr);
    }

    return NextResponse.json({ error: 'Could not extract legible text from image/label. Please upload a clear document/photo.' }, { status: 422 });

  } catch (error) {
    console.error("Vision API Route Error:", error);
    return NextResponse.json({ error: 'Internal Server Error while scanning document' }, { status: 500 });
  }
}
