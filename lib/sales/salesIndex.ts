import { priority, type Entry } from '@/lib/collections/model';
import { FieldPath, FieldValue, type DocumentReference, type Transaction as Tx } from 'firebase-admin/firestore';
import { createHash } from 'node:crypto';
import { netSalesPaise, moneyPaise, isPostedTransaction, postedPaymentPaise } from '@/lib/parties/ledger';
import { invoiceBalanceDue } from '@/lib/sales/payment';
import type { Transaction } from '@/types';

import { invoicePreview, shardCount as shards, shareReads, sumShards } from '@/lib/transactions/overview';
import { backfillNumbers, normalizeSearch } from '@/lib/transactions/documentNumber';
export { normalizeSearch };
const widths = [1, 2, 3, 6, 12];
const batchSize = 50;
export type Amounts = {
  month: string; sales: number; received: number; due: number;
  number?: string; customer?: string; date: string; follow?: Entry | null; searchFormat?: number;
};
type Change = { row: Transaction; previous?: Amounts };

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

// Firestore automatically indexes each leaf of a map. Ordering by a fragment's
// date selects only invoices containing it and supports the existing date/id cursor.
// Encode the fragment as one safe path segment (including dots and Unicode).
function tokenKey(term: string) {
  return 't' + Buffer.from(term).toString('base64url');
}

function searchFields(number: string, customer: string, date: string) {
  const tokens = Object.fromEntries(termsFor([number, customer]).map(term => [tokenKey(term), date]));
  return { tokens, searchFormat: 1 };
}

// Older workspaces already have financial projections. Upgrade just the search
// fields, without recalculating balances, touching invoice locks or losing follow-ups.
async function upgradeSearch(tx: Tx, business: DocumentReference, marker: DocumentReference, after?: string) {
  const limit = 75;
  let page = business.collection('_salesIndex').orderBy(FieldPath.documentId())
    .select('number', 'customer', 'date', 'searchFormat').limit(limit);
  if (after) page = page.startAfter(after);
  const { docs } = await tx.get(page);
  for (const doc of docs) {
    const data = doc.data();
    if (data.searchFormat === 1 || typeof data.number !== 'string') continue;
    tx.update(doc.ref, { ...searchFields(data.number, data.customer ?? '', data.date ?? ''), terms: FieldValue.delete() });
  }
  const done = docs.length < limit;
  tx.update(marker, { searchReady: done, searchAfter: done ? FieldValue.delete() : docs.at(-1)!.id });
  return done;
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
    const sales = netSalesPaise(row);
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
    const queue = invoice ? priority(row, previous?.follow) : {};
    if (invoice && previous?.searchFormat === 1 && previous.number === number && previous.customer === customer && previous.date === date) {
      // Payments and returns do not change the search terms.
      tx.update(ref, { sales, received, due, ...queue, preview: invoicePreview(row) });
    } else {
      tx.set(ref, {
        month, sales, received, due, date,
        ...(invoice ? { number, customer, ...queue, preview: invoicePreview(row), ...searchFields(number, customer, date) } : {}),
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
export async function prepareSalesIndex(tx: Tx, business: DocumentReference, substring = false) {
  const marker = business.collection('_salesTotals').doc('progress');
  const saved = (await tx.get(marker)).data();
  // Revisit v1 projections once. Apply differences against each stored contribution
  // so a retry or a payment during migration cannot count a receipt twice.
  const state = saved?.version === 2 ? saved : undefined;
  if (state?.ready && state.numbersReserved) {
    if (!substring || state.searchReady) return true;
    return upgradeSearch(tx, business, marker, state.searchAfter);
  }
  // Only a complete pass from the beginning proves every projection was upgraded.
  const searchReady = !state?.ready && (!state?.after || state.searchReady === true);
  let query = business.collection('transactions').where('type', 'in', ['sale_invoice', 'sales_credit_note'])
    .orderBy(FieldPath.documentId()).limit(batchSize)
    .select('type', 'status', 'number', 'partyName', 'date', 'dueDate', 'amountPaid', 'grandTotal', 'returnedTotal');
  if (state?.reserving && state.after) query = query.startAfter(state.after);
  const docs = (await tx.get(query)).docs;
  if (state?.ready) {
    await backfillNumbers(tx, business, docs, false);
  } else if (docs.length) {
    const indexed = await tx.getAll(...docs.map(doc => salesIndexRef(business, doc.id)),
      { fieldMask: ['month', 'sales', 'received', 'due', 'number', 'customer', 'date', 'follow', 'searchFormat'] });
    await backfillNumbers(tx, business, docs, false);
    const changes: Change[] = [];
    docs.forEach((doc, i) => {
      const row = { ...doc.data(), id: doc.id } as Transaction;
      const previous = indexed[i].data() as Amounts | undefined;
      if (!previous || (row.type === 'sale_invoice' && previous.received !== postedPaymentPaise(row))) {
        changes.push({ row, previous });
      } else if (row.type === 'sale_invoice' && previous.searchFormat !== 1) {
        const number = normalizeSearch(row.number ?? '');
        const customer = normalizeSearch(row.partyName ?? '');
        tx.update(indexed[i].ref, { number, customer, ...searchFields(number, customer, row.date ?? ''), terms: FieldValue.delete() });
      }
    });
    writeSalesIndex(tx, business, changes);
  }
  const complete = docs.length < batchSize;
  const ready = complete || state?.ready === true;
  tx.set(marker, complete ? { version: 2, ready, numbersReserved: true, searchReady }
    : { version: 2, ready, searchReady, reserving: true, after: docs[docs.length - 1].id });
  return ready && (!substring || (complete && searchReady));
}

export const readSalesTotals = shareReads(async (business: DocumentReference, month: string) =>
  business.firestore.runTransaction(async tx => {
    const sum = (field: string, prefix = 'all') => sumShards(tx, business, '_salesTotals', prefix, field);
    const [sales, received, due] = await Promise.all([sum('sales', month), sum('received'), sum('due')]);
    return { sales, received, due };
  }, { readOnly: true }));

type Cursor = { date: string; id: string };
type SearchOptions = { exact?: boolean; compact?: boolean };
export const searchInvoices = shareReads(async (business: DocumentReference, term: string, after?: Cursor,
  purchases = false, options: SearchOptions = {}) => {
  const chars = Array.from(term);
  const width = widths.filter(n => n <= chars.length).at(-1);
  if (!width) throw new Error('Missing search term');
  const index = business.collection(purchases ? '_purchaseIndex' : '_salesIndex');
  const fragment = chars.slice(-width).join('');
  const matches = options.exact ? index.where('number', '==', term).orderBy('date', 'desc')
    : purchases ? index.where('terms', 'array-contains', fragment).orderBy('date', 'desc')
    : index.orderBy(new FieldPath('tokens', tokenKey(fragment)), 'desc');
  const page = matches.orderBy(FieldPath.documentId(), 'desc')
    .select('date', 'number', 'customer', ...(options.compact ? ['preview'] : [])).limit(51);
  const type = purchases ? 'purchase_invoice' : 'sale_invoice';
  const ids: string[] = [];
  const found = new Map<string, Record<string, unknown>>();
  let next = after;
  for (let round = 0; round < 5; round++) {
    const batch = await (next ? page.startAfter(next.date, next.id) : page).get();
    for (const doc of batch.docs) {
      if (ids.length === 50) break;
      next = { date: doc.get('date'), id: doc.id };
      if (!options.exact && !doc.get('number').includes(term) && !doc.get('customer').includes(term)) continue;
      ids.push(doc.id);
      const preview = options.compact && doc.get('preview');
      if (preview) found.set(doc.id, { ...preview, ...next, type });
    }
    if (batch.empty || (batch.size < 51 && next?.id === batch.docs.at(-1)?.id)) next = undefined;
    if (!next || ids.length === 50) break;
  }
  // Existing workspaces retain their indexes. Fetch only missing previews or explicitly requested full rows.
  const missing = ids.filter(id => !found.has(id));
  if (missing.length) {
    const docs = await business.firestore.getAll(...missing.map(id => business.collection('transactions').doc(id)));
    for (const doc of docs) {
      if (doc.get('type') !== type) continue;
      const row = doc.data() as Transaction;
      found.set(doc.id, options.compact ? { ...invoicePreview(row), type, date: row.date, id: doc.id } : { ...row, id: doc.id });
    }
  }
  const rows = ids.flatMap(id => found.has(id) ? [found.get(id)!] : []);
  return { rows, next };
});
