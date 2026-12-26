import { collection, getDocsFromServer, limit, orderBy, query, startAfter, where,
  type Firestore, type QueryDocumentSnapshot } from 'firebase/firestore';
import type { Transaction } from '@/types';

export const INVOICE_PAGE_SIZE = 50;

export async function invoicePage(db: Firestore, businessId: string, after?: QueryDocumentSnapshot) {
  const snapshot = await getDocsFromServer(query(
    collection(db, 'businesses', businessId, 'transactions'),
    where('type', '==', 'sale_invoice'), orderBy('date', 'desc'),
    ...(after ? [startAfter(after)] : []), limit(INVOICE_PAGE_SIZE + 1),
  ));
  // Snapshot cursors include the document ID, so same-day invoices cannot skip a page.
  return {
    rows: snapshot.docs.slice(0, INVOICE_PAGE_SIZE).map(doc => ({ ...doc.data(), id: doc.id }) as Transaction),
    next: snapshot.size > INVOICE_PAGE_SIZE ? snapshot.docs[INVOICE_PAGE_SIZE - 1] : undefined,
  };
}
