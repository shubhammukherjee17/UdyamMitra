import { createHash } from 'node:crypto';
import type { DocumentReference, Transaction } from 'firebase-admin/firestore';
import { normalizeSearch } from '@/lib/sales/salesIndex';
import { SaleError } from '@/lib/sales/server';

type Numbered = { number: string; date: string; partyId: string; partyName?: string };

export function numberIdentity(row: Numbered, purchase: boolean) {
  const year = Number(row.date.slice(0, 4)) - (row.date.slice(5, 7) < '04' ? 1 : 0);
  const vendor = row.partyId === 'walk-in'
    ? ['walk-in', normalizeSearch(row.partyName || 'Walk-in Vendor')] : ['party', row.partyId];
  const number = normalizeSearch(row.number);
  const key = JSON.stringify([purchase ? vendor : 'sales', year, number]);
  return { year, number, key: createHash('sha256').update(key).digest('hex') };
}

// Call after all posting reads. A shared document makes simultaneous first
// writers conflict even if both initially observed an empty query.
export async function reserveNumber(tx: Transaction, business: DocumentReference, id: string,
  row: Numbered, purchase: boolean, prior?: Numbered) {
  const { year, number, key } = numberIdentity(row, purchase);
  const locks = business.collection('_documentNumbers');
  const target = locks.doc(key);
  const previousKey = prior?.number && prior.date ? numberIdentity(prior, purchase).key : key;
  const marker = business.collection(purchase ? '_purchaseTotals' : '_salesTotals').doc('progress');
  const [lock, progress, previous] = await tx.getAll(target, marker,
    ...(previousKey !== key ? [locks.doc(previousKey)] : []));
  const conflict = () => new SaleError(409, purchase
    ? 'This supplier already has a bill with that number this financial year.'
    : 'This invoice number is already used this financial year.');
  if (lock.exists && lock.get('id') !== id) throw conflict();
  if (!lock.exists) {
    const records = business.collection('transactions');
    const type = purchase ? 'purchase_invoice' : 'sale_invoice';
    const fields = ['number', 'date', 'partyId', 'partyName', 'status', 'type'];
    // Restores omit derived indexes. Check the source until preparation completes.
    const indexed = progress.get('ready') === true;
    const start = year + '-04-01';
    const end = (year + 1) + '-04-01';
    const matches = indexed
      ? await tx.get(business.collection(purchase ? '_purchaseIndex' : '_salesIndex')
        .where('number', '==', number).select('date'))
      : await tx.get(records.where('type', '==', type).where('date', '>=', start)
        .where('date', '<', end).orderBy('date', 'desc').select(...fields));
    const candidates = matches.docs.filter(doc => doc.id !== id && doc.get('date') >= start && doc.get('date') < end);
    const docs = indexed && candidates.length
      ? await tx.getAll(...candidates.map(doc => records.doc(doc.id)), { fieldMask: fields })
      : candidates;
    for (const doc of docs) {
      const data = doc.data();
      if (data?.type !== type || data.status === 'draft' || !data.number || !data.date) continue;
      if (numberIdentity(data as Numbered, purchase).key === key) throw conflict();
    }
    tx.create(target, { id });
  }
  if (previous?.get('id') === id) tx.delete(previous.ref);
}
