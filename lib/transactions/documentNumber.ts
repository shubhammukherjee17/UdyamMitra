import { createHash } from 'node:crypto';
import type { DocumentReference, QueryDocumentSnapshot, Transaction } from 'firebase-admin/firestore';
import { SaleError } from '@/lib/sales/server';

type Numbered = { number: string; date: string; partyId: string; partyName?: string };

export function normalizeSearch(text: string) {
  return text.normalize('NFC').trim().toLowerCase();
}

export function numberIdentity(row: Numbered, purchase: boolean) {
  const year = Number(row.date.slice(0, 4)) - (row.date.slice(5, 7) < '04' ? 1 : 0);
  const vendor = row.partyId === 'walk-in'
    ? ['walk-in', normalizeSearch(row.partyName || 'Walk-in Vendor')] : ['party', row.partyId];
  const number = normalizeSearch(row.number);
  const key = JSON.stringify([purchase ? vendor : 'sales', year, number]);
  return { year, number, key: createHash('sha256').update(key).digest('hex') };
}

// Reuse the bounded overview migration. Never choose a winner for historical duplicates.
export async function backfillNumbers(tx: Transaction, business: DocumentReference,
  docs: QueryDocumentSnapshot[], purchase: boolean) {
  const ids = new Map<string, string | null>();
  for (const doc of docs) {
    const row = doc.data();
    if (row.type !== (purchase ? 'purchase_invoice' : 'sale_invoice') || row.status === 'draft' ||
        !row.number || !row.date) continue;
    const { key } = numberIdentity(row as Numbered, purchase);
    ids.set(key, ids.has(key) ? null : doc.id);
  }
  if (!ids.size) return;
  const locks = business.collection('_documentNumbers');
  const existing = await tx.getAll(...Array.from(ids.keys(), key => locks.doc(key)));
  for (const lock of existing) {
    const id = ids.get(lock.id);
    if (lock.get('duplicate') || (id && lock.get('id') === id)) continue;
    if (lock.exists || !id) tx.set(lock.ref, { duplicate: true });
    else tx.create(lock.ref, { id });
  }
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
  const duplicate = lock.get('duplicate') === true;
  if (lock.exists && !duplicate && lock.get('id') !== id) throw conflict();
  if (!lock.exists && progress.get('ready') && progress.get('numbersReserved') === true) {
    tx.create(target, { id });
  } else if (!lock.exists || duplicate) {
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
    if (duplicate) tx.set(target, { id });
    else tx.create(target, { id });
  }
  if (previous?.get('id') === id) tx.delete(previous.ref);
}
