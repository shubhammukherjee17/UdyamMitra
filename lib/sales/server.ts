import type { DocumentReference, Transaction } from 'firebase-admin/firestore';
import { PostingBusy } from '@/lib/transactions/runPosting';
import { FirebaseAdminConfigError, isFirebaseCredentialError } from '@/lib/firebase/admin';
import { hasPermissionLevel } from '@/types/team';

export class SaleError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const FIREBASE_ADMIN_MISSING_MESSAGE =
  'Service temporarily unavailable. Please try again later.';

export function saleErrorResponse(error: unknown, logLabel: string, fallbackMessage: string) {
  if (error instanceof PostingBusy) {
    return Response.json({ error: error.message }, { status: 503, headers: { 'Retry-After': '2', 'Cache-Control': 'no-store' } });
  }
  if (error instanceof SaleError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof FirebaseAdminConfigError || isFirebaseCredentialError(error)) {
    console.error(logLabel, 'Server credentials unavailable.');
    return Response.json(
      { error: FIREBASE_ADMIN_MISSING_MESSAGE },
      { status: 503 },
    );
  }
  // SDK messages and stack traces can contain customer data and document paths.
  const code = (error as { code?: unknown } | null)?.code;
  console.error(logLabel, typeof code === 'number' && Number.isInteger(code) && code >= 0 && code <= 16
    ? 'RPC status ' + code : 'Unexpected service error.');
  return Response.json({ error: fallbackMessage }, { status: 503 });
}

export async function requireSalesEdit(tx: Transaction, business: DocumentReference, uid: string) {
  return requireLedgerEdit(tx, business, uid, 'sales');
}

export function requireLedgerEdit(tx: Transaction, business: DocumentReference, uid: string, module: 'sales' | 'purchases' | 'expenses' | 'inventory' | 'banking') {
  return requireLedgerAccess(tx, business, uid, module, 'edit');
}

export async function requireLedgerAccess(
  tx: Transaction, business: DocumentReference, uid: string, module: 'sales' | 'purchases' | 'expenses' | 'inventory' | 'banking' | 'parties', level: 'edit' | 'view',
) {
  const denied = () => new SaleError(403, `${module[0].toUpperCase()}${module.slice(1)} ${level} access is required.`);
  const workspace = await tx.get(business);
  if (!workspace.exists) throw denied();
  if (workspace.get('ownerId') === uid) return;
  const member = (await tx.get(business.collection('members').doc(uid))).data();
  if (!member || (member.status !== undefined && member.status !== 'active') ||
    !hasPermissionLevel(member.permissions, null, module, level)) {
    throw denied();
  }
}

export async function readSalesBody(request: Request, limit: number) {
  if (Number(request.headers.get('content-length')) > limit) throw new SaleError(413, 'The request is too large.');
  const reader = request.body?.getReader();
  if (!reader) throw new SaleError(400, 'A JSON request body is required.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => {});
        throw new SaleError(413, 'The request is too large.');
      }
      chunks.push(value);
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, size))) as unknown;
  } catch (error) {
    if (error instanceof SaleError) throw error;
    throw new SaleError(400, 'The request must contain valid JSON.');
  } finally {
    reader.releaseLock();
  }
}
