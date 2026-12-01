import { NextResponse } from 'next/server';
import { PDFParse } from 'pdf-parse';
import Tesseract from 'tesseract.js';
import { getAIApiKey } from '@/lib/ai/config';
import { NVIDIA_CHAT_MODEL } from '@/lib/ai/reply';
import { z } from 'zod';
import { aiBusinessId, AiRequestError, requireAiRequest } from '@/lib/ai/workspaceRequest';
import { requestNvidia } from '@/lib/ai/nvidia';

export const dynamic = 'force-dynamic';

const input = z.object({
  businessId: aiBusinessId,
  fileBase64: z.string().min(1).optional(),
  imageBase64: z.string().min(1).optional(),
  mode: z.enum(['document', 'item', 'bulk_items']).default('document'),
}).strict().refine((value) => Boolean(value.fileBase64) !== Boolean(value.imageBase64));
const permittedMime = /^(?:image\/(?:jpeg|png|webp|gif|bmp|tiff|heic|heif|avif)|application\/(?:pdf|csv|vnd\.ms-excel)|text\/(?:csv|plain))$/i;
const maxPdfPages = 15;

async function extractFromText(text: string, apiKey: string, mode: string = 'document'): Promise<string> {
  if (text.length > 48_000) throw new AiRequestError(413, 'The document contains too much text for an AI scan.');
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

  const response = await requestNvidia(apiKey, payload);

  if (!response.ok) {
    console.warn('Document extraction provider returned', response.status);
    throw new AiRequestError(502, 'The document extraction service could not complete the scan.');
  }

  const data = await response.json();
  let resultText = data.choices?.[0]?.message?.content || "{}";
  resultText = resultText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
  return resultText;
}

export async function POST(req: Request) {
  try {
    const { fileBase64, imageBase64, mode: scanMode } = await requireAiRequest(req, 'vision', input, ({ mode }) => ({
      module: mode === 'document' ? 'purchases' : 'inventory',
      level: 'edit',
    }));
    const dataUrl = fileBase64 ?? imageBase64 ?? '';
    const comma = dataUrl.indexOf(',');
    const mime = comma >= 0 ? /^data:([a-z\d./+-]+);base64$/i.exec(dataUrl.slice(0, comma))?.[1] : 'image/jpeg';
    if (!mime || !permittedMime.test(mime)) throw new AiRequestError(415, 'Unsupported document type.');
    const mimeType = mime.toLowerCase();
    const base64Data = dataUrl.slice(comma + 1);
    const unpadded = base64Data.replace(/={1,2}$/, '');
    if (!unpadded || /[^a-z\d+/]/i.test(unpadded) || unpadded.length % 4 === 1 ||
      (unpadded.length !== base64Data.length && base64Data.length % 4 !== 0)) {
      throw new AiRequestError(400, 'The document data is not valid base64.');
    }
    const apiKey = getAIApiKey();
    if (!apiKey) {
      return NextResponse.json({ error: 'AI Vision / OCR service unconfigured. Missing NVIDIA_API_KEY.' }, { status: 503 });
    }
    const imageBuffer = Buffer.from(base64Data, 'base64');

    // 1. PDF Document Handler
    if (mimeType === 'application/pdf') {
      const parser = new PDFParse({ data: imageBuffer });
      try {
        const pdfData = await parser.getText({ first: maxPdfPages });
        if (pdfData.total > maxPdfPages) throw new AiRequestError(413, 'Scan PDFs with 15 pages or fewer.');

        if (pdfData && pdfData.text && pdfData.text.trim().length > 10) {
          const resultText = await extractFromText(pdfData.text, apiKey, scanMode);
          return NextResponse.json({ result: resultText });
        }
      } catch (e: unknown) {
        if (e instanceof AiRequestError) throw e;
        console.warn('PDF text parsing failed, falling back to OCR.');
      } finally {
        await parser.destroy();
      }
    }

    // 2. CSV / Plain Text Handler
    if (mimeType === 'text/csv' || mimeType.includes('csv') || mimeType === 'application/vnd.ms-excel' || mimeType.startsWith('text/')) {
      const resultText = await extractFromText(imageBuffer.toString('utf-8'), apiKey, scanMode);
      return NextResponse.json({ result: resultText });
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

      const response = await requestNvidia(apiKey, payload);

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
    } catch {
      console.warn('NVIDIA Vision request failed, falling back to OCR.');
    }

    // 4. Fallback Method: Tesseract OCR + NVIDIA Nemotron Structuring
    try {
      const { data: { text: ocrText } } = await Tesseract.recognize(imageBuffer, 'eng');
      if (ocrText && ocrText.trim().length > 5) {
        const resultText = await extractFromText(ocrText, apiKey, scanMode);
        return NextResponse.json({ result: resultText });
      }
    } catch (ocrErr) {
      if (ocrErr instanceof AiRequestError) throw ocrErr;
      console.warn('OCR fallback failed.');
    }

    return NextResponse.json({ error: 'Could not extract legible text from image/label. Please upload a clear document/photo.' }, { status: 422 });

  } catch (error) {
    if (error instanceof AiRequestError) return error.toResponse();
    console.error("Vision API Route Error:", error);
    return NextResponse.json({ error: 'Internal Server Error while scanning document' }, { status: 500 });
  }
}
