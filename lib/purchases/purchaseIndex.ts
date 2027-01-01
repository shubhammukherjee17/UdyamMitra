import { createHash } from 'node:crypto';
import { FieldPath, FieldValue, type DocumentReference, type Transaction as Tx } from 'firebase-admin/firestore';
import { moneyPaise, isPostedTransaction } from '@/lib/parties/ledger';
import { normalizeSearch, searchFields, upgradeSearch } from '@/lib/sales/salesIndex';
import { backfillNumbers } from '@/lib/transactions/documentNumber';
import { invoiceBalanceDue } from '@/lib/sales/payment';
import type { Transaction } from '@/types';

import { invoicePreview, shardCount as shards, shareReads, sumShards } from '@/lib/transactions/overview';
const batchSize = 50;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export const supplierKey = (id: string, name: string) => hash(id && id !== 'walk-in' ? 'id:' + id : 'name:' + normalizeSearch(name || 'Walk-in Vendor'));
export const purchaseIndexRef = (business: DocumentReference, id: string) => business.collection('_purchaseIndex').doc(id);
export type PurchaseAmounts = {
  month: string; net: number; tax: number; due: number; supplier: string;
  number?: string; customer?: string; date: string; searchFormat?: number;
};

export function writePurchases(tx: Tx, business: DocumentReference,
  changes: { row: Transaction; previous?: PurchaseAmounts }[]) {
  const totals = new Map<string, Record<string, number>>();
  const vendors = new Map<string, { amount: number; name?: string }>();
  function add(key: string, field: string, amount: number) {
    if (!amount) return;
    const delta = totals.get(key) ?? {};
    delta[field] = (delta[field] ?? 0) + amount;
    totals.set(key, delta);
  }
  function owe(id: string, amount: number, name?: string) {
    if (!amount) return;
    const prior = vendors.get(id);
    vendors.set(id, { amount: (prior?.amount ?? 0) + amount, name: name ?? prior?.name });
  }
  for (const { row, previous } of changes) {
    const bill = row.type === 'purchase_invoice';
    const sign = !isPostedTransaction(row) ? 0 : bill ? 1 : -1;
    const date = row.date ?? '';
    const month = /^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : '';
    const net = sign * moneyPaise(row.grandTotal);
    const tax = sign * moneyPaise(row.taxAmountTotal);
    const due = sign === 1 ? moneyPaise(invoiceBalanceDue(row) ?? 0) : 0;
    const name = String(row.partyName || 'Walk-in Vendor');
    const customer = normalizeSearch(name);
    const number = normalizeSearch(String(row.number ?? ''));
    const supplier = supplierKey(row.partyId, name);
    const shard = parseInt(hash(row.id).slice(0, 2), 16) % shards;
    add('all-' + shard, 'due', due - (previous?.due ?? 0));
    add('all-' + shard, 'tax', tax - (previous?.tax ?? 0));
    if (previous?.month) add(previous.month + '-' + shard, 'net', -previous.net);
    if (month) add(month + '-' + shard, 'net', net);
    if (previous) owe(previous.supplier, -previous.due);
    owe(supplier, due, name);
    const ref = purchaseIndexRef(business, row.id);
    const amounts = { month, net, tax, due, supplier, date };
    if (bill && previous?.searchFormat === 1 && previous.number === number && previous.customer === customer && previous.date === date) {
      tx.update(ref, { ...amounts, preview: invoicePreview(row) });
    } else {
      tx.set(ref, { ...amounts, ...(bill ? { number, customer, preview: invoicePreview(row), ...searchFields(number, customer, date) } : {}) });
    }
  }
  for (const [id, delta] of totals) {
    const fields = Object.entries(delta).filter(([, amount]) => amount)
      .map(([field, amount]) => [field, FieldValue.increment(amount)]);
    if (fields.length) tx.set(business.collection('_purchaseTotals').doc(id), Object.fromEntries(fields), { merge: true });
  }
  for (const [id, { amount, name }] of vendors) {
    if (amount || name) tx.set(business.collection('_supplierDues').doc(id), {
      due: FieldValue.increment(amount), ...(name ? { name } : {}),
    }, { merge: true });
  }
}

// Keep the checkpoint and monetary changes atomic, including during concurrent posting.
export async function preparePurchases(tx: Tx, business: DocumentReference, substring = false) {
  const marker = business.collection('_purchaseTotals').doc('progress');
  const state = (await tx.get(marker)).data();
  if (state?.ready && state.numbersReserved) {
    if (!substring || state.searchReady) return true;
    return upgradeSearch(tx, business, marker, state.searchAfter, true);
  }
  // A partially completed legacy pass may have skipped earlier bills.
  const searchReady = !state?.ready && (!state?.after || state.searchReady === true);
  let query = business.collection('transactions').where('type', 'in', ['purchase_invoice', 'purchase_debit_note'])
    .orderBy(FieldPath.documentId()).limit(batchSize)
    .select('type','status','date','partyId','partyName','number','grandTotal','taxAmountTotal',
      'amountPaid','returnedTotal','category','purchaseRevision','items');
  if (state?.reserving && state.after) query = query.startAfter(state.after);
  const docs = (await tx.get(query)).docs;
  if (state?.ready) {
    await backfillNumbers(tx, business, docs, true);
  } else if (docs.length) {
    const indexed = await tx.getAll(...docs.map(doc => purchaseIndexRef(business, doc.id)), { fieldMask: ['searchFormat', 'month'] });
    await backfillNumbers(tx, business, docs, true);
    docs.forEach((doc, i) => {
      if (indexed[i].exists && indexed[i].get('searchFormat') !== 1 && doc.get('type') === 'purchase_invoice') {
        const number = normalizeSearch(String(doc.get('number') ?? ''));
        const customer = normalizeSearch(String(doc.get('partyName') || 'Walk-in Vendor'));
        tx.update(indexed[i].ref, { number, customer, ...searchFields(number, customer, doc.get('date') ?? ''), terms: FieldValue.delete() });
      }
    });
    writePurchases(tx, business, docs.flatMap((doc, i) => indexed[i].exists ? [] :
      [{ row: { ...doc.data(), id: doc.id } as Transaction }]));
  }
  const complete = docs.length < batchSize;
  const ready = complete || state?.ready === true;
  tx.set(marker, complete ? { ready, numbersReserved: true, searchReady }
    : { ready, searchReady, reserving: true, after: docs[docs.length - 1].id });
  return ready && (!substring || (complete && searchReady));
}

export const readPurchaseTotals = shareReads(async (business: DocumentReference, month: string) => {
  const suppliers = business.collection('_supplierDues').where('due', '>', 0).orderBy('due', 'desc').limit(3);
  return business.firestore.runTransaction(async tx => {
    const sum = (field: string, prefix = 'all') => sumShards(tx, business, '_purchaseTotals', prefix, field);
    const [net, due, tax, top] = await Promise.all([sum('net', month), sum('due'), sum('tax'), tx.get(suppliers)]);
    return { net, due, tax,
      vendors: top.docs.map(doc => ({ id: doc.id, name: doc.get('name'), amount: doc.get('due') / 100 })) };
  }, { readOnly: true });
});
