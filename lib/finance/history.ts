import type { DocumentReference, Transaction as Tx } from 'firebase-admin/firestore';
import type { Transaction } from '@/types';
import { SaleError } from '@/lib/sales/server';

export const policyRef = (business: DocumentReference) => business.collection('_businessPolicies').doc('period');
export const history = (business: DocumentReference) => business.collection('_financialHistory');
export const collectionDay = (timestamp: string) => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date(timestamp));

export async function requireOpen(tx: Tx, business: DocumentReference, ...days: string[]) {
  const through = (await tx.get(policyRef(business))).get('through');
  if (through && days.some(day => typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(day) || day.slice(0, 10) <= through)) {
    throw new SaleError(409, 'Books are closed through ' + through + '. Ask the owner to review the period lock.');
  }
}

type Invoice = Omit<Transaction, 'id'>;
export function version(row: Invoice, lines = false) {
  return {
    number: row.number ?? '', type: row.type, date: row.date ?? '', status: row.status,
    partyId: row.partyId ?? '', partyName: row.partyName ?? '', grandTotal: row.grandTotal ?? null,
    amountPaid: row.amountPaid ?? null, returnedTotal: row.returnedTotal ?? 0,
    revision: row.saleRevision ?? row.purchaseRevision ?? 0,
    ...(lines ? { subTotal: row.subTotal ?? null, discountTotal: row.discountTotal ?? null,
      taxAmountTotal: row.taxAmountTotal ?? null, dueDate: row.dueDate ?? '', items: row.items ?? [],
      customerPhone: row.customerPhone ?? '', customerAddress: row.customerAddress ?? '' } : {}),
  };
}

export type Recovery = 'reverse payment' | 'reinstate payment' | 'restore edit' | 'recover expense';
export type Entry = {
  actor: string; action: string; reference: string; label: string;
  before: object | null; after: object | null;
  recovery?: Recovery; related?: string; reason?: string; source?: string;
};
export function logChange(tx: Tx, business: DocumentReference, entry: Entry) {
  const ref = history(business).doc();
  tx.create(ref, { ...entry, at: new Date().toISOString() });
  return ref.id;
}
