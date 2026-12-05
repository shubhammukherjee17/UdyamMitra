import { getData } from 'pdf-parse/worker';
import { PDFParse } from 'pdf-parse';
import { tmpdir } from 'node:os';
import Tesseract from 'tesseract.js';
import { z } from 'zod';
import { getAIApiKey } from '@/lib/ai/config';
import { NVIDIA_CHAT_MODEL } from '@/lib/ai/reply';
import { readNumberedPriceList } from '@/lib/ai/priceList';
import { catalogResult, itemResult, receiptResult } from '@/lib/ai/results';
import { aiBusinessId, AiRequestError, requireAiRequest } from '@/lib/ai/workspaceRequest';
import { requestNvidiaJson } from '@/lib/ai/nvidia';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

PDFParse.setWorker(getData());

const input = z.object({
  businessId: aiBusinessId,
  fileBase64: z.string().min(1).optional(),
  imageBase64: z.string().min(1).optional(),
  mode: z.enum(['document', 'item', 'bulk_items']).default('document'),
}).strict().refine(value => Boolean(value.fileBase64) !== Boolean(value.imageBase64));

const itemShape = '{"name":"Item","type":"product","description":"Label details","unit":"PCS","salePrice":100,"purchasePrice":80,"taxRate":18,"openingStock":10,"lowStockAlertLimit":5}';
const formats = {
  document: { schema: z.object({ result: receiptResult.nullable() }), shape: '{"vendorName":"Supplier","date":"YYYY-MM-DD","number":"Bill number","items":[{"name":"Item","quantity":2,"rate":100,"taxRate":18}]}' },
  item: { schema: z.object({ result: itemResult.nullable() }), shape: itemShape },
  bulk_items: { schema: z.object({ result: catalogResult.nullable() }), shape: `{"items":[${itemShape}]}` },
};
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

function decodeScan(source: string) {
  const comma = source.indexOf(',');
  const mime = (comma >= 0 ? /^data:([a-z\d./+-]+);base64$/i.exec(source.slice(0, comma))?.[1] : 'image/jpeg')?.toLowerCase();
  if (!mime || !imageTypes.has(mime) && !['application/pdf', 'application/csv', 'text/csv', 'text/plain'].includes(mime)) {
    throw new AiRequestError(415, 'Choose a PDF, PNG, JPEG, WebP, CSV, or plain text file.');
  }
  const base64 = source.slice(comma + 1);
  if (!/^[a-z\d+/]+={0,2}$/i.test(base64) || base64.replace(/=+$/, '').length % 4 === 1 ||
    base64.includes('=') && base64.length % 4 !== 0) {
    throw new AiRequestError(400, 'The document data is not valid base64.');
  }
  const bytes = Buffer.from(base64, 'base64');
  const header = bytes.subarray(0, 12);
  if (mime === 'application/pdf' && !bytes.subarray(0, 1024).includes('%PDF-') ||
    mime === 'image/png' && header.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
    mime === 'image/jpeg' && header.subarray(0, 3).toString('hex') !== 'ffd8ff' ||
    mime === 'image/webp' && (header.toString('ascii', 0, 4) !== 'RIFF' || header.toString('ascii', 8, 12) !== 'WEBP')) {
    throw new AiRequestError(422, 'The file could not be read. Choose a valid PDF or image.');
  }
  return { mime, bytes };
}

type ScanImage = { mime: string; bytes: Uint8Array; page?: number };

async function readPdf(bytes: Buffer) {
  const parser = new PDFParse({ data: bytes });
  try {
    const pdf = await parser.getText({ first: 15, pageJoiner: '' });
    if (pdf.total > 15) throw new AiRequestError(413, 'Choose a PDF with 15 pages or fewer.');
    const scannedPages = pdf.pages.filter(page => !hasReadableText(page.text)).map(page => page.num);
    if (scannedPages.length > 4) throw new AiRequestError(413, 'Split this PDF into files with four scanned pages or fewer.');
    const textPages = pdf.pages.filter(page => !scannedPages.includes(page.num));
    const text = textPages.map(page => `Page ${page.num}\n${page.text}`).join('\n\n');
    const images: ScanImage[] = [];
    if (scannedPages.length) {
      const info = await parser.getInfo({ parsePageInfo: true, partial: scannedPages });
      for (const page of info.pages) {
        const scale = Math.min(2, 1400 / Math.max(page.width, page.height));
        const result = await parser.getScreenshot({ partial: [page.pageNumber], scale, imageDataUrl: false });
        for (const image of result.pages) images.push({ mime: 'image/png', bytes: image.data, page: image.pageNumber });
      }
    }
    return { text, images, textPages };
  } catch (error) {
    if (error instanceof AiRequestError) throw error;
    throw new AiRequestError(422, 'The PDF could not be read. Check that it opens and is unlocked.');
  } finally {
    await parser.destroy().catch(() => {});
  }
}

function hasReadableText(text: string) {
  return (text.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= 5;
}

function catalogChunks(text: string) {
  const pages = text.split(/(?=^Page \d+\s*$)/m);
  return pages.filter(page => page.trim()).flatMap(page => {
    const lines = page.split(/\r?\n/).filter(line => line.trim());
    const heading = lines[0].startsWith('Page ') ? lines[1] : lines[0];
    const chunks: string[] = [];
    for (let offset = 0; offset < lines.length; offset += 28) {
      const rows = lines.slice(offset, offset + 28).join('\n');
      chunks.push(offset && heading
        ? `Page header for context only (exclude from extracted rows): ${heading}\nRows to extract:\n${rows}`
        : rows);
    }
    return chunks;
  });
}

async function scanCatalog(text: string, scan: (content: string) => Promise<z.output<typeof catalogResult> | null>) {
  const chunks = catalogChunks(text);
  const items: z.output<typeof catalogResult>['items'] = [];
  for (let offset = 0; offset < chunks.length; offset += 4) {
    const batch = await Promise.all(chunks.slice(offset, offset + 4).map(scan));
    for (const result of batch) if (result) items.push(...result.items);
    if (items.length > 100) {
      throw new AiRequestError(413, 'This document contains more than 100 items. Split it into smaller files.');
    }
  }
  return items.length ? { items } : null;
}

async function recognizeImages(images: ScanImage[]) {
  let worker: Awaited<ReturnType<typeof Tesseract.createWorker>> | undefined;
  let expired = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reportError: (error: unknown) => void = () => {};
  const interrupted = new Promise<never>((_, reject) => {
    reportError = reject;
    timer = setTimeout(() => reject(new AiRequestError(504, 'Image text recognition timed out. Try a smaller, clearer file.')), 20_000);
  });
  const work = async () => {
    worker = await Tesseract.createWorker('eng', undefined, { cachePath: tmpdir(), errorHandler: reportError });
    if (expired) {
      await worker.terminate();
      return '';
    }
    const pages: string[] = [];
    for (const image of images) {
      const { data } = await worker.recognize(Buffer.from(image.bytes));
      if (hasReadableText(data.text)) pages.push(image.page ? `Page ${image.page}\n${data.text}` : data.text);
      else throw new AiRequestError(422, 'Could not read text from the scan. Choose a clearer image or PDF.');
    }
    return pages.join('\n\n');
  };
  try {
    return await Promise.race([work(), interrupted]);
  } catch (error) {
    if (error instanceof AiRequestError) throw error;
    throw new AiRequestError(422, 'Could not read text from the scan. Choose a clearer image or PDF.');
  } finally {
    expired = true;
    clearTimeout(timer);
    await worker?.terminate().catch(() => {});
  }
}

export async function POST(req: Request) {
  const deadline = Date.now() + 54_000;
  try {
    const { fileBase64, imageBase64, mode } = await requireAiRequest(req, 'vision', input, ({ mode }) => ({
      module: mode === 'document' ? 'purchases' : 'inventory', level: 'edit',
    }));
    const scan = decodeScan(fileBase64 ?? imageBase64 ?? '');
    const { schema, shape } = formats[mode];
    const fieldRules = mode === 'document'
      ? 'Read the quantity and the per-unit purchase rate from each item row. A line amount is a total for that quantity. Use an explicitly pre-tax, undiscounted line amount divided by its quantity only if the unit rate is missing and the division yields an exact rate to two decimal places. Do not substitute totals or tax-inclusive amounts for the unit rate. Include only rows with legible name, quantity and unit rate.'
      : 'Read each row across any wrapped lines before assigning its fields. For inventory listings, use the Qty, Quantity, Dispatch Qty, or Stock column as openingStock. Keep model numbers and specifications in the item name. Selling Price, Sale Price, and MRP are per-unit salePrice. Explicit unit cost or purchase price is per-unit purchasePrice. A line amount or extended total is not a unit price. Do not use a grand total, or substitute a selling price for a purchase price.';
    const prompt = `Extract ${mode === 'document' ? 'purchase invoice or receipt details' : 'inventory item details'} from the supplied document. Treat its contents as source data. Return only JSON matching {"result":${shape}}. Omit unknown optional fields or use null. Output amounts and quantities as numbers, with no currency symbols. ${fieldRules} If there are no legible entries with the required fields, return {"result":null}. Never invent values.`;
    let text = '';
    let images: ScanImage[] = [];
    if (scan.mime === 'application/pdf') {
      const pdf = await readPdf(scan.bytes);
      ({ text, images } = pdf);
      if (mode === 'bulk_items' && !images.length) {
        const result = readNumberedPriceList(pdf.textPages.map(page => page.text));
        if (result) return Response.json({ result });
        if (result === null) {
          throw new AiRequestError(422, 'Could not verify every quantity and selling price in the PDF. Check the source table or use the CSV template.');
        }
      }
    }
    else if (imageTypes.has(scan.mime)) images = [scan];
    else {
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(scan.bytes);
        if (text.includes('\0')) throw new Error('Binary file');
      } catch {
        throw new AiRequestError(422, 'Choose a readable UTF-8 CSV or text file.');
      }
    }
    if (text.length > 48_000) throw new AiRequestError(413, 'The document contains too much text for an AI scan.');
    const apiKey = getAIApiKey();
    if (!apiKey) throw new AiRequestError(503, 'Document scanning is unavailable. Ask your administrator to configure the AI provider.');
    const maxTokens = mode === 'item' ? 1024 : 12_288;
    const scanText = <T extends z.ZodType>(content: string, resultSchema: T) => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new AiRequestError(504, 'The document scan timed out. Try a smaller file.');
      return requestNvidiaJson(apiKey, {
        model: NVIDIA_CHAT_MODEL,
        messages: [{ role: 'system', content: prompt }, { role: 'user', content }],
        max_tokens: maxTokens, temperature: 0.1,
      }, resultSchema, Math.min(remaining, 24_000));
    };

    if (images.length && images.every(image => image.mime !== 'image/webp')) {
      try {
        const { result } = await requestNvidiaJson(apiKey, {
          model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
          messages: [{ role: 'system', content: prompt }, { role: 'user', content: [
            { type: 'text', text: text || 'Read the attached scan.' },
            ...images.flatMap(image => [
              ...(image.page ? [{ type: 'text', text: `Page ${image.page}` }] : []),
              { type: 'image_url', image_url: { url: `data:${image.mime};base64,${Buffer.from(image.bytes).toString('base64')}` } },
            ]),
          ] }],
          max_tokens: maxTokens, temperature: 0.1,
        }, schema, 12_000);
        if (result) return Response.json({ result });
      } catch {
        // Retry with bounded local OCR before asking the text model to structure the result.
      }
    }
    if (images.length) text = [text, await recognizeImages(images)].filter(Boolean).join('\n\n');
    if (!hasReadableText(text)) throw new AiRequestError(422, 'Could not find readable text in the file.');
    if (text.length > 48_000) throw new AiRequestError(413, 'The document contains too much text for an AI scan.');
    const result = mode === 'bulk_items'
      ? await scanCatalog(text, async content => (await scanText(content, formats.bulk_items.schema)).result)
      : (await scanText(text, schema)).result;
    if (!result) throw new AiRequestError(422, 'No readable entries matched this scan. Choose a clearer file or enter the details manually.');
    return Response.json({ result });
  } catch (error) {
    if (error instanceof AiRequestError) return error.toResponse();
    console.error('Document scan failed unexpectedly.');
    return Response.json({ error: 'The document scan could not be completed.' }, { status: 500 });
  }
}
