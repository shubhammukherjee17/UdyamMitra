import type { User } from 'firebase/auth';
import { workspaceRevision } from '@/lib/workspace/revision';

type AiEndpoint = '/api/chat' | '/api/tax-assistant' | '/api/ai/extract-transaction'
  | '/api/ai/financial-intelligence' | '/api/vision';

export const maxAiScanFileBytes = 3 * 1024 * 1024 - 384;

export function scanDataUrl(file: File, data: string) {
  return /\.csv$/i.test(file.name) ? data.replace(/^data:[^,]*,/, 'data:text/csv;base64,') : data;
}

export async function postWorkspaceAI(
  endpoint: AiEndpoint,
  user: User | null,
  businessId: string | null,
  input: object,
) {
  if (!user || !businessId) throw new Error('Sign in and open a workspace to use AI.');
  const isCurrent = workspaceRevision.capture();
  const token = await user.getIdToken();
  if (!isCurrent()) throw new Error('The active workspace changed.');
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ...input, businessId }),
  });
  const data = await response.json().catch(() => null);
  if (!isCurrent()) throw new Error('The active workspace changed.');
  if (!response.ok || !data) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'The workspace AI request failed.');
  }
  return data;
}
