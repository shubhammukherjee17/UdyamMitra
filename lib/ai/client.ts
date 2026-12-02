import type { User } from 'firebase/auth';
import { workspaceRevision } from '@/lib/workspace/revision';
import { catalogResult, insightsResult, itemResult, receiptResult, replyResult, transactionResult } from '@/lib/ai/results';
import { z } from 'zod';

const responses = {
  '/api/chat': replyResult,
  '/api/tax-assistant': replyResult,
  '/api/ai/extract-transaction': z.object({ result: transactionResult }),
  '/api/ai/financial-intelligence': z.object({ insights: insightsResult }),
  '/api/vision': z.object({ result: z.unknown() }),
};
type AiEndpoint = keyof typeof responses;

const maxAiScanFileBytes = 3 * 1024 * 1024 - 384;

const scanMime: Record<string, string> = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  csv: 'text/csv', txt: 'text/plain',
};
export const acceptedScans = Object.keys(scanMime).map(extension => `.${extension}`).join(',');

async function readAiScan(file: File) {
  const mime = scanMime[file.name.split('.').pop()?.toLowerCase() ?? ''];
  if (!mime) throw new Error('Choose a PDF, PNG, JPEG, WebP, CSV, or plain text file.');
  if (!file.size) throw new Error('The selected file is empty.');
  if (file.size > maxAiScanFileBytes) throw new Error('Choose a document under 3 MB.');
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const data = reader.result;
      if (typeof data === 'string' && data.includes(',')) resolve(`data:${mime};base64,${data.slice(data.indexOf(',') + 1)}`);
      else reject(new Error('Could not read the selected file.'));
    };
    reader.onerror = reader.onabort = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

const scanSchemas = { document: receiptResult, item: itemResult, bulk_items: catalogResult };

export async function scanWorkspaceFile<Mode extends keyof typeof scanSchemas>(
  file: File, mode: Mode, user: User | null, businessId: string | null,
): Promise<z.output<(typeof scanSchemas)[Mode]>> {
  const isCurrent = workspaceRevision.capture();
  const fileBase64 = await readAiScan(file);
  if (!isCurrent()) throw new Error('The active workspace changed.');
  const data = await postWorkspaceAI('/api/vision', user, businessId, { fileBase64, mode });
  const result = scanSchemas[mode].safeParse(data.result);
  if (!result.success) throw new Error('The scan did not return usable details. Try a clearer file.');
  return result.data as z.output<(typeof scanSchemas)[Mode]>;
}

export async function postWorkspaceAI<Endpoint extends AiEndpoint>(
  endpoint: Endpoint,
  user: User | null,
  businessId: string | null,
  input: object,
): Promise<z.output<(typeof responses)[Endpoint]>> {
  if (!user || !businessId) throw new Error('Sign in and open a workspace to use AI.');
  const isCurrent = workspaceRevision.capture();
  const token = await user.getIdToken();
  if (!isCurrent()) throw new Error('The active workspace changed.');
  const signal = AbortSignal.timeout(endpoint === '/api/vision' ? 55_000 : 20_000);
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ...input, businessId }),
    signal,
  }).catch(() => {
    throw new Error(signal.aborted ? 'The AI request timed out. Try again.' : 'The AI service could not be reached. Check your connection.');
  });
  const data = await response.json().catch(() => null);
  if (!isCurrent()) throw new Error('The active workspace changed.');
  if (signal.aborted) throw new Error('The AI request timed out. Try again.');
  if (!response.ok || !data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'The workspace AI request failed.');
  }
  const parsed = responses[endpoint].safeParse(data);
  if (!parsed.success) throw new Error('The AI service returned an invalid response. Try again.');
  return parsed.data as z.output<(typeof responses)[Endpoint]>;
}
