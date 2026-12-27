import { FieldPath, FieldValue, type DocumentReference, type Transaction as Tx } from 'firebase-admin/firestore';
import { createHash } from 'node:crypto';
import { moneyPaise, isPostedTransaction, postedPaymentPaise } from '@/lib/parties/ledger';
import { invoiceBalanceDue } from '@/lib/sales/payment';
import type { Transaction } from '@/types';

const widths = [1, 2, 3, 6, 12];
const shards = 8;
const batchSize = 50;
export type Amounts = {
  month: string; sales: number; received: number; due: number;
  number?: string; customer?: string; date: string;
};
type Change = { row: Transaction; previous?: Amounts };

export function normalizeSearch(text: string) {
  return text.normalize('NFC').trim().toLowerCase();
}

// Use code points so a token never splits a surrogate pair.
export function termsFor(values: string[]) {
  const terms = new Set<string>();
  for (const value of values) {
    const chars = Array.from(value);
    for (const n of widths) {
      for (let i = 0; i <= chars.length - n; i++) terms.add(chars.slice(i, i + n).join(''));
    }
  }
  return [...terms];
}

export function salesIndexRef(business: DocumentReference, id: string) {
  return business.collection('_salesIndex').doc(id);
}

export function writeSalesIndex(tx: Tx, business: DocumentReference, changes: Change[]) {
  const deltas = new Map<string, Record<string, number>>();
  function add(key: string, field: string, amount: number) {
    if (!amount) return;
    const delta = deltas.get(key) ?? {};
    delta[field] = (delta[field] ?? 0) + amount;
    deltas.set(key, delta);
  }

  for (const { row, previous } of changes) {
    const invoice = row.type === 'sale_invoice';
    const posted = isPostedTransaction(row);
    const date = row.date ?? '';
    const month = /^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : '';
    const sales = posted ? moneyPaise(row.grandTotal) * (invoice ? 1 : -1) : 0;
    const received = invoice ? postedPaymentPaise(row) : 0;
    const due = posted && invoice ? moneyPaise(invoiceBalanceDue(row) ?? 0) : 0;
    const shard = createHash('sha256').update(row.id).digest()[0] % shards;
    add('all-' + shard, 'received', received - (previous?.received ?? 0));
    add('all-' + shard, 'due', due - (previous?.due ?? 0));
    if (previous?.month) add(previous.month + '-' + shard, 'sales', -previous.sales);
    if (month) add(month + '-' + shard, 'sales', sales);
    const number = normalizeSearch(String(row.number ?? ''));
    const customer = normalizeSearch(String(row.partyName ?? ''));
    const ref = salesIndexRef(business, row.id);
    if (invoice && previous?.number === number && previous.customer === customer && previous.date === date) {
      // Payments and returns do not change the search terms.
      tx.update(ref, { sales, received, due });
    } else {
      tx.set(ref, {
        month, sales, received, due, date,
        ...(invoice ? { number, customer, terms: termsFor([number, customer]) } : {}),
      });
    }
  }
  for (const [key, fields] of deltas) {
    const increments = Object.entries(fields).filter(([, value]) => value !== 0)
      .map(([field, value]) => [field, FieldValue.increment(value)]);
    if (increments.length) tx.set(business.collection('_salesTotals').doc(key), Object.fromEntries(increments), { merge: true });
  }
}

// The cursor, missing projections and their increments commit together. New posts
// behind the cursor already have a projection from their own posting transaction.
export async function prepareSalesIndex(tx: Tx, business: DocumentReference) {
  const marker = business.collection('_salesTotals').doc('progress');
  const saved = (await tx.get(marker)).data();
  // Revisit v1 projections once. Apply differences against each stored contribution
  // so a retry or a payment during migration cannot count a receipt twice.
  const state = saved?.version === 2 ? saved : undefined;
  if (state?.ready) return true;
  let query = business.collection('transactions').where('type', 'in', ['sale_invoice', 'sales_credit_note'])
    .orderBy(FieldPath.documentId()).limit(batchSize)
    .select('type', 'status', 'number', 'partyName', 'date', 'amountPaid', 'grandTotal', 'returnedTotal');
  if (state?.after) query = query.startAfter(state.after);
  const docs = (await tx.get(query)).docs;
  if (docs.length) {
    const indexed = await tx.getAll(...docs.map(doc => salesIndexRef(business, doc.id)),
      { fieldMask: ['month', 'sales', 'received', 'due', 'number', 'customer', 'date'] });
    const changes: Change[] = [];
    docs.forEach((doc, i) => {
      const row = { ...doc.data(), id: doc.id } as Transaction;
      const previous = indexed[i].data() as Amounts | undefined;
      if (!previous || (row.type === 'sale_invoice' && previous.received !== postedPaymentPaise(row))) {
        changes.push({ row, previous });
      }
    });
    writeSalesIndex(tx, business, changes);
  }
  const ready = docs.length < batchSize;
  tx.set(marker, ready ? { version: 2, ready } : { version: 2, ready, after: docs[docs.length - 1].id });
  return ready;
}

export async function readSalesTotals(business: DocumentReference, month: string) {
  const refs = [month, 'all'].flatMap(prefix => Array.from({ length: shards }, (_, i) =>
    business.collection('_salesTotals').doc(prefix + '-' + i)));
  const docs = await business.firestore.getAll(...refs);
  const sum = (field: string) => {
    const amount = docs.reduce((total, doc) => total + (doc.get(field) ?? 0), 0);
    if (!Number.isSafeInteger(amount)) throw new Error('Sales total outside safe range');
    return amount / 100;
  };
  return { sales: sum('sales'), received: sum('received'), due: sum('due') };
}

type Cursor = { date: string; id: string };
export async function searchInvoices(business: DocumentReference, term: string, after?: Cursor, purchases = false) {
  const chars = Array.from(term);
  const width = widths.filter(n => n <= chars.length).at(-1);
  if (!width) throw new Error('Missing search term');
  const token = chars.slice(-width).join('');
  const page = business.collection(purchases ? '_purchaseIndex' : '_salesIndex').where('terms', 'array-contains', token)
    .orderBy('date', 'desc').orderBy(FieldPath.documentId(), 'desc')
    .select('date', 'number', 'customer').limit(51);
  const ids: string[] = [];
  let next = after;
  // Limit false-positive work on common substrings, retaining an exact resume cursor.
  for (let round = 0; round < 5; round++) {
    const batch = await (next ? page.startAfter(next.date, next.id) : page).get();
    for (const doc of batch.docs) {
      if (ids.length === 50) break;
      next = { date: doc.get('date'), id: doc.id };
      if (doc.get('number').includes(term) || doc.get('customer').includes(term)) ids.push(doc.id);
    }
    if (batch.empty || (batch.size < 51 && next?.id === batch.docs.at(-1)?.id)) next = undefined;
    if (!next || ids.length === 50) break;
  }
  const docs = ids.length ? await business.firestore.getAll(...ids.map(id => business.collection('transactions').doc(id))) : [];
  const rows = docs.filter(doc => doc.get('type') === (purchases ? 'purchase_invoice' : 'sale_invoice')).map(doc => ({ ...doc.data(), id: doc.id }));
  return { rows, next };
}
