import type { DocumentReference, Transaction } from 'firebase-admin/firestore';
import { hasPermissionLevel } from '@/types/team';

export class SaleError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function requireSalesEdit(tx: Transaction, business: DocumentReference, uid: string) {
  return requireLedgerEdit(tx, business, uid, 'sales');
}

export async function requireLedgerEdit(tx: Transaction, business: DocumentReference, uid: string, module: 'sales' | 'purchases' | 'expenses' | 'inventory') {
  const denied = () => new SaleError(403, `${module[0].toUpperCase()}${module.slice(1)} edit access is required.`);
  const workspace = await tx.get(business);
  if (!workspace.exists) throw denied();
  if (workspace.get('ownerId') === uid) return;
  const member = (await tx.get(business.collection('members').doc(uid))).data();
  if (!member || (member.status !== undefined && member.status !== 'active') ||
    !hasPermissionLevel(member.permissions, null, module, 'edit')) {
    throw denied();
  }
}

export async function readSalesBody(request: Request, limit: number) {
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
