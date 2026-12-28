import { runPosting } from '@/lib/transactions/runPosting';
import { collectionDay, logChange, requireOpen, version } from '@/lib/finance/history';
import { purchaseIndexRef, writePurchases, type PurchaseAmounts } from '@/lib/purchases/purchaseIndex';
import { requireDirectPosting, writeBusinessAudit } from '@/lib/approvals/audit';
import { isPostedTransaction } from '@/lib/parties/ledger';
import type { Firestore } from 'firebase-admin/firestore';
import { salesIndexRef, writeSalesIndex, type Amounts } from '@/lib/sales/salesIndex';
import type { Transaction } from '@/types';
import { collectionCents, invoicePaymentEntry, recordedInvoiceAmounts, type PaymentRequest } from '@/lib/sales/payment';
import { requireLedgerEdit, SaleError } from '@/lib/sales/server';

export async function recordPayment(db: Firestore, uid: string, input: PaymentRequest, purchase = false) {
  let cents: number;
  try {
    cents = collectionCents(input.amount);
  } catch (error) {
    throw new SaleError(400, (error as Error).message);
  }
  const business = db.collection('businesses').doc(input.businessId);
  const invoiceRef = business.collection('transactions').doc(input.invoiceId);
  const paymentRef = business.collection('transactions').doc(`pay-${input.requestId}`);
  const date = new Date().toISOString();
  return runPosting(db, async (tx) => {
    await requireLedgerEdit(tx, business, uid, purchase ? 'purchases' : 'sales');
    const [invoiceSnapshot, paymentSnapshot, index] = await tx.getAll(invoiceRef, paymentRef, (purchase ? purchaseIndexRef : salesIndexRef)(business, invoiceRef.id));
    const saved = invoiceSnapshot.data() as Omit<Transaction, 'id'> | undefined;
    if (!saved || saved.type !== (purchase ? 'purchase_invoice' : 'sale_invoice')) throw new SaleError(404, 'Invoice or bill not found.');
    const previous = paymentSnapshot.data() as Omit<Transaction, 'id'> | undefined;
    if (previous) {
      if (previous.type !== (purchase ? 'payment_out' : 'payment_in') || previous.paymentSource !== 'collection' ||
        previous.recordedBy !== uid || previous.linkedInvoiceId !== input.invoiceId || previous.amountPaid !== cents / 100) {
        throw new SaleError(409, 'This payment request was already used for a different payment.');
      }
      return { invoice: { ...saved, id: invoiceRef.id }, payment: { ...previous, id: paymentRef.id } };
    }
    await requireOpen(tx, business, collectionDay(date));
    const revision = (purchase ? saved.purchaseRevision : saved.saleRevision) ?? 0;
    if (input.revision !== undefined && input.revision !== revision) {
      throw new SaleError(409, 'The balance changed. Reload and verify payments before trying again.');
    }
    if (saved.status === 'draft') throw new SaleError(409, 'Post the document before recording payment.');
    if (purchase) {
      await requireDirectPosting(tx, business, uid, input.requestId);
      if (!isPostedTransaction({ ...saved, id: invoiceRef.id })) throw new SaleError(409, 'Post the bill before recording a payment.');
    }
    if (saved.status === 'cancelled') throw new SaleError(409, 'This invoice is cancelled.');
    if (saved.status === 'paid') throw new SaleError(409, 'This invoice is already fully paid.');
    let amounts;
    try {
      amounts = recordedInvoiceAmounts(saved);
    } catch (error) {
      throw new SaleError(409, (error as Error).message);
    }
    if (cents > amounts.remaining) throw new SaleError(409, 'Amount cannot exceed the current balance due.');
    const updates = {
      amountPaid: (amounts.paid + cents) / 100,
      status: cents === amounts.remaining ? 'paid' as const : 'partially_paid' as const,
      lastModifiedAt: date, ...(purchase ? { purchaseRevision: (saved.purchaseRevision ?? 0) + 1 }
        : { saleRevision: (saved.saleRevision ?? 0) + 1 }),
    };
    const payment = invoicePaymentEntry(saved, invoiceRef.id, paymentRef.id, cents / 100, date, 'collection', uid);
    tx.update(invoiceRef, updates);
    if (purchase) writePurchases(tx, business, [{ row: { ...saved, ...updates, id: invoiceRef.id }, previous: index.data() as PurchaseAmounts | undefined }]);
    else writeSalesIndex(tx, business, [{ row: { ...saved, ...updates, id: invoiceRef.id }, previous: index.data() as Amounts | undefined }]);
    tx.create(paymentRef, payment);
    logChange(tx, business, { actor: uid, action: purchase ? 'Supplier payment' : 'Customer payment',
      reference: invoiceRef.id, related: paymentRef.id, label: saved.number || invoiceRef.id,
      before: version(saved), after: version({ ...saved, ...updates }), recovery: 'reverse payment' });
    writeBusinessAudit(tx, business, { actor: uid, action: purchase ? 'Record supplier payment' : 'Record customer payment',
      reference: invoiceRef.id, outcome: 'accepted', detail: paymentRef.id });
    return { invoice: { ...saved, ...updates, id: invoiceRef.id }, payment: { ...payment, id: paymentRef.id } };
  }, { workspace: business.id, keys: ['document:' + invoiceRef.id, 'document:' + paymentRef.id] });
}
