import { AggregateField, FieldPath, type DocumentReference, type Transaction as Tx } from 'firebase-admin/firestore';
import { isPurchaseDraft } from '@/lib/parties/ledger';
import type { Transaction } from '@/types';

export const shardCount = 8;

// Each field lives on a different subset of shards. Combining the sums in one
// query would omit documents missing one of the other aggregate fields.
export async function sumShards(tx: Tx, business: DocumentReference, collection: string, prefix: string, field: string) {
  const ids = Array.from({ length: shardCount }, (_, i) => prefix + '-' + i);
  const query = business.collection(collection).where(FieldPath.documentId(), 'in', ids)
    .orderBy(field).aggregate({ amount: AggregateField.sum(field) });
  const { amount } = (await tx.get(query)).data();
  if (!Number.isSafeInteger(amount)) throw new Error('Total outside safe range');
  return amount / 100;
}

export function invoicePreview(row: Transaction) {
  return {
    number: String(row.number ?? ''), partyName: String(row.partyName ?? ''),
    status: isPurchaseDraft(row) ? 'draft' : row.status ?? 'unpaid',
    amountPaid: row.amountPaid ?? 0, grandTotal: row.grandTotal ?? 0,
  };
}

// Share only concurrent reads on one server instance, after each caller's access check.
// A completed request leaves no cached financial data or failed promises.
export function shareReads<Args extends unknown[], Result>(
  read: (business: DocumentReference, ...args: Args) => Promise<Result>,
) {
  const clients = new WeakMap<DocumentReference['firestore'], Map<string, Promise<Result>>>();
  return (business: DocumentReference, ...args: Args) => {
    const client = business.firestore;
    let active = clients.get(client);
    if (!active) {
      active = new Map();
      clients.set(client, active);
    }
    const key = JSON.stringify([business.path, ...args]);
    const existing = active.get(key);
    if (existing) return existing;
    if (active.size >= 256) return read(business, ...args);
    const result = read(business, ...args).finally(() => active.delete(key));
    active.set(key, result);
    return result;
  };
}
