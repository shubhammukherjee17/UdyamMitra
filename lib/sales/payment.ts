import { z } from 'zod';
import type { Transaction } from '@/types';
import { invoicePayment } from '@/lib/sales/invoice';
import { cashMovements } from '@/lib/transactions/cashFlow';

const id = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
export const paymentRequest = z.object({
  businessId: id, invoiceId: id, requestId: z.uuid(), amount: z.number(),
  revision: z.number().int().nonnegative().optional(),
}).strict();
export type PaymentRequest = z.infer<typeof paymentRequest>;

export function recordedInvoiceAmounts(invoice: Pick<Transaction, 'grandTotal' | 'amountPaid' | 'status' | 'returnedTotal'>) {
  const toCents = (amount: number) => {
    const value = Math.round((amount + Number.EPSILON) * 100);
    if (!Number.isFinite(amount) || amount < 0 || !Number.isSafeInteger(value)) {
      throw new Error('The invoice has an invalid total or recorded payment amount.');
    }
    return value;
  };
  const total = toCents(invoice.grandTotal);
  const paid = toCents(invoice.amountPaid ??
    (invoice.status === 'paid' ? invoice.grandTotal : invoice.status === 'partially_paid' ? NaN : 0));
  const credited = invoice.returnedTotal === undefined ? 0 : toCents(invoice.returnedTotal);
  if (credited > total) throw new Error('The return credit exceeds the invoice total.');
  return { total, paid, remaining: Math.max(0, total - paid - credited), credited };
}

export function invoiceBalanceDue(invoice: Pick<Transaction, 'grandTotal' | 'amountPaid' | 'status' | 'returnedTotal'>) {
  try {
    return recordedInvoiceAmounts(invoice).remaining / 100;
  } catch {
    return null;
  }
}

function cashPayments(period: Transaction[], all: Transaction[], direction: 'inflow' | 'outflow') {
  const ids = new Set(period.map(row => row.id));
  return cashMovements(all).reduce((sum, row) => sum + (row.direction === direction && ids.has(row.recordId) ? row.paise : 0), 0) / 100;
}

export function salesCashReceipts(period: Transaction[], all: Transaction[]) {
  return cashPayments(period, all, 'inflow');
}

export function purchaseCashPayments(period: Transaction[], all: Transaction[]) {
  return cashPayments(period, all, 'outflow');
}

export function collectionCents(amount: number) {
  if (amount <= 0) throw new Error('Amount must be greater than zero.');
  const { amountPaid } = invoicePayment(amount, Number.MAX_SAFE_INTEGER);
  if (amountPaid === 0) throw new Error('Amount must be at least one paisa.');
  return Math.round(amountPaid * 100);
}

export function invoicePaymentEntry(
  invoice: Omit<Transaction, 'id'>,
  invoiceId: string,
  entryId: string,
  amount: number,
  date: string,
  source: 'at_invoice' | 'collection',
  uid: string,
): Omit<Transaction, 'id'> {
  return {
    type: invoice.type === 'purchase_invoice' ? 'payment_out' : 'payment_in',
    number: `PAY-${entryId.slice(4, 16).toUpperCase()}`, date,
    partyId: invoice.partyId, partyName: invoice.partyName,
    ...(invoice.customerPhone ? { customerPhone: invoice.customerPhone } : {}),
    ...(invoice.customerAddress ? { customerAddress: invoice.customerAddress } : {}),
    items: [], subTotal: 0, taxAmountTotal: 0, discountTotal: 0,
    grandTotal: amount, amountPaid: amount, status: 'paid', linkedInvoiceId: invoiceId,
    paymentSource: source, recordedBy: uid,
  };
}
