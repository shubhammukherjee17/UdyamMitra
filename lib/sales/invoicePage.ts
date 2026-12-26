import { collection, getDocsFromServer, limit, orderBy, query, startAfter, where,
  type Firestore, type QueryDocumentSnapshot } from 'firebase/firestore';
import type { Transaction } from '@/types';

export const INVOICE_PAGE_SIZE = 50;

export async function invoicePage(db: Firestore, businessId: string, after?: QueryDocumentSnapshot, kind: 'sale_invoice' | 'purchase_invoice' | 'purchase_order' = 'sale_invoice') {
  const snapshot = await getDocsFromServer(query(
    collection(db, 'businesses', businessId, 'transactions'),
    where('type', '==', kind), orderBy('date', 'desc'),
    ...(after ? [startAfter(after)] : []), limit(INVOICE_PAGE_SIZE + 1),
  ));
  // Snapshot cursors include the document ID, so same-day invoices cannot skip a page.
  return {
    rows: snapshot.docs.slice(0, INVOICE_PAGE_SIZE).map(doc => ({ ...doc.data(), id: doc.id }) as Transaction),
    next: snapshot.size > INVOICE_PAGE_SIZE ? snapshot.docs[INVOICE_PAGE_SIZE - 1] : undefined,
  };
}

export async function orderPage(db: Firestore, businessId: string, term: string, signal: AbortSignal, after?: QueryDocumentSnapshot) {
  let cursor = after;
  for (let i = 0; i < 5; i++) {
    signal.throwIfAborted();
    const page = await invoicePage(db, businessId, cursor, 'purchase_order');
    const rows = term ? page.rows.filter(row =>
      row.partyName?.toLowerCase().includes(term) || row.number?.toLowerCase().includes(term)) : page.rows;
    if (rows.length || !page.next) return { rows, next: page.next };
    cursor = page.next;
  }
  return { rows: [], next: cursor };
}
