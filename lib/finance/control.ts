import { createHash } from 'node:crypto';
import type { DocumentReference, Transaction as Tx, DocumentData } from 'firebase-admin/firestore';
import { z } from 'zod';
import type { Transaction } from '@/types';
import { collectionDay, history, logChange, policyRef, requireOpen, version } from '@/lib/finance/history';
import { SaleError } from '@/lib/sales/server';
import { runPosting } from '@/lib/transactions/runPosting';
import { writeBusinessAudit } from '@/lib/approvals/audit';
import { isPostedTransaction, moneyPaise } from '@/lib/parties/ledger';
import { recordedInvoiceAmounts } from '@/lib/sales/payment';
import { salesIndexRef, writeSalesIndex, type Amounts } from '@/lib/sales/salesIndex';
import { purchaseIndexRef, writePurchases, type PurchaseAmounts } from '@/lib/purchases/purchaseIndex';
import { saveInvoice } from '@/lib/sales/saveInvoice';
import { savePurchaseBill } from '@/lib/purchases/saveBill';
import { saleRequest } from '@/lib/sales/invoice';
import { purchaseRequest } from '@/lib/purchases/bill';
import { recordExpenseRequest } from '@/lib/expenses/request';
import { recordApprovedExpense } from '@/lib/expenses/post';
import { returnCalendarDay } from '@/lib/transactions/returns';

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const scope = { businessId: id };
const change = { ...scope, requestId: z.uuid(), reason: z.string().trim().min(4).max(500) };
export const command = z.discriminatedUnion('action', [
  z.strictObject({ ...scope, action: z.literal('list'), after: id.optional() }),
  z.strictObject({ ...scope, action: z.literal('detail'), eventId: id }),
  z.strictObject({ ...change, action: z.literal('period'), through: z.iso.date().nullable(), revision: z.number().int().nonnegative() }),
  z.strictObject({ ...change, action: z.literal('correct'), eventId: id }),
  z.strictObject({ ...change, action: z.literal('review'), asOf: z.iso.datetime(), index: z.number().int().min(0).max(99),
    resolved: z.boolean(), previous: z.uuid().nullable() }),
]);
type Correction = Extract<z.infer<typeof command>, { action: 'correct' }>;
const conflict = () => new SaleError(409, 'This version is no longer eligible. Refresh and review the latest records.');

async function paymentChange(tx: Tx, business: DocumentReference, actor: string, input: Correction, entry: DocumentData) {
  const ledger = business.collection('transactions');
  const invoiceRef = ledger.doc(entry.reference), paymentRef = ledger.doc(entry.related);
  const sale = entry.after.type === 'sale_invoice';
  const [invoice, payment, match, index] = await tx.getAll(invoiceRef, paymentRef,
    business.collection('_bankMatches').doc('payment-' + paymentRef.id),
    (sale ? salesIndexRef : purchaseIndexRef)(business, invoiceRef.id));
  const row = { ...invoice.data(), id: invoice.id } as Transaction;
  const receipt = payment.data();
  const undo = entry.recovery === 'reverse payment';
  if (match.exists) throw new SaleError(409, 'Remove the bank statement match before correcting this payment.');
  if (!invoice.exists || row.type !== entry.after.type || !isPostedTransaction(row) ||
      (sale ? row.saleRevision : row.purchaseRevision) !== entry.after.revision ||
      !receipt || receipt.paymentSource !== 'collection' || receipt.linkedInvoiceId !== row.id ||
      receipt.type !== (sale ? 'payment_in' : 'payment_out') || receipt.partyId !== row.partyId ||
      receipt.status !== (undo ? 'paid' : 'cancelled') || receipt.grandTotal !== receipt.amountPaid ||
      (!undo && receipt.reversal !== input.eventId)) throw conflict();
  await requireOpen(tx, business, collectionDay(receipt.date));
  const cents = moneyPaise(receipt.amountPaid);
  const amounts = recordedInvoiceAmounts(row);
  const paid = amounts.paid + (undo ? -cents : cents);
  if (cents <= 0 || paid < 0 || paid > amounts.total || amounts.paid !== moneyPaise(entry.after.amountPaid)
      || paid !== moneyPaise(entry.before.amountPaid)) throw conflict();
  const updates = { amountPaid: paid / 100, status: entry.before.status as Transaction['status'],
    lastModifiedAt: new Date().toISOString(), [sale ? 'saleRevision' : 'purchaseRevision']: entry.after.revision + 1 };
  const after = { ...row, ...updates };
  const event = logChange(tx, business, { actor, reference: row.id, related: paymentRef.id, label: entry.label,
    action: undo ? 'Reversed payment' : 'Reinstated payment', reason: input.reason, source: input.eventId,
    recovery: undo ? 'reinstate payment' : 'reverse payment', before: version(row), after: version(after) });
  tx.update(invoiceRef, updates);
  tx.update(paymentRef, { status: undo ? 'cancelled' : 'paid', reversal: undo ? event : null });
  if (sale) writeSalesIndex(tx, business, [{ row: after, previous: index.data() as Amounts | undefined }]);
  else writePurchases(tx, business, [{ row: after, previous: index.data() as PurchaseAmounts | undefined }]);
}

async function recover(tx: Tx, business: DocumentReference, uid: string, input: Correction, entry: DocumentData) {
  const db = business.firestore;
  const correction = { source: input.eventId, reason: input.reason };
  const base = { businessId: business.id, requestId: input.requestId };
  const old = entry.before;
  if (entry.recovery === 'restore edit') {
    const sale = old.type === 'sale_invoice';
    const items = (old.items as Transaction['items']).map(({ itemId, name, quantity, rate, discount, taxRate, orderLineIndex }) =>
      ({ itemId, quantity, rate, discount, taxRate, ...(!sale ? { name, ...(orderLineIndex !== undefined ? { orderLineIndex } : {}) } : {}) }));
    const draft = { ...base, revision: entry.after.revision, number: old.number, date: old.date.slice(0, 10),
      partyId: old.partyId, items, amountPaid: 0 };
    const check = (result: Transaction) => {
      if (result.grandTotal !== old.grandTotal || result.taxAmountTotal !== old.taxAmountTotal) throw conflict();
    };
    if (sale) {
      const saved = saleRequest.safeParse({ ...draft, invoiceId: entry.reference, customerName: old.partyName,
        customerPhone: old.customerPhone, customerAddress: old.customerAddress, ...(old.dueDate ? { dueDate: old.dueDate.slice(0, 10) } : {}) });
      if (!saved.success) throw conflict();
      check((await saveInvoice(db, uid, saved.data, { tx, correction })).invoice);
    } else {
      const saved = purchaseRequest.safeParse({ ...draft, billId: entry.reference, vendorName: old.partyName,
        vendorPhone: old.customerPhone, vendorAddress: old.customerAddress });
      if (!saved.success) throw conflict();
      check((await savePurchaseBill(db, uid, saved.data, { tx, actor: uid, correction })).invoice);
    }
  } else if (entry.recovery === 'recover expense') {
    const saved = recordExpenseRequest.safeParse({ ...base, action: 'record', categoryId: old.categoryId,
      date: old.date.slice(0, 10), amount: old.amount, paymentMethod: old.paymentMethod, notes: old.notes ?? '' });
    if (!saved.success || old.isInventoryLoss || old.recurringScheduleId || (await tx.get(business.collection('expenses').doc(entry.reference))).exists) throw conflict();
    const { expense } = await recordApprovedExpense(db, uid, saved.data, tx, uid);
    logChange(tx, business, { ...correction, actor: uid, action: 'Recovered expense', reference: expense.id,
      related: entry.reference, label: entry.label, before: null, after: expense });
  } else if (entry.recovery === 'reverse payment' || entry.recovery === 'reinstate payment') {
    await paymentChange(tx, business, uid, input, entry);
  } else throw conflict();
}

export function control(business: DocumentReference, uid: string, input: z.infer<typeof command>) {
  return runPosting(business.firestore, async tx => {
    if ((await tx.get(business)).get('ownerId') !== uid) throw new SaleError(403, 'Only the owner can review or correct these records.');
    const events = history(business);
    const policy = policyRef(business);
    const actions = business.collection('_financialActions');
    if (input.action === 'list') {
      const lock = await tx.get(policy);
      let query = events.orderBy('at', 'desc');
      if (input.after) {
        const cursor = await tx.get(events.doc(input.after));
        if (!cursor.exists) throw conflict();
        query = query.startAfter(cursor);
      }
      const page = await tx.get(query.select('at', 'actor', 'label', 'action', 'reference', 'reason').limit(26));
      return { through: lock.get('through') ?? null, revision: lock.get('revision') ?? 0,
        rows: page.docs.slice(0, 25).map(doc => ({ ...doc.data(), id: doc.id })), next: page.size > 25 ? page.docs[24].id : null };
    }
    if (input.action === 'detail') {
      const [event, used] = await tx.getAll(events.doc(input.eventId), actions.doc('used-' + input.eventId));
      if (!event.exists) throw new SaleError(404, 'Version unavailable.');
      return { ...event.data(), id: event.id, corrected: used.exists };
    }
    const receipt = actions.doc(input.requestId);
    const signature = createHash('sha256').update(JSON.stringify({ uid, ...input })).digest('hex');
    const prior = await tx.get(receipt);
    if (prior.exists) {
      if (prior.get('signature') !== signature) throw conflict();
      return { ok: true };
    }
    let action: string, reference: string;
    if (input.action === 'period') {
      const lock = await tx.get(policy);
      if ((lock.get('revision') ?? 0) !== input.revision || (lock.get('through') ?? null) === input.through) throw conflict();
      if (input.through && input.through > returnCalendarDay()) throw new SaleError(400, 'Choose today or an earlier date.');
      action = input.through ? 'Changed period lock' : 'Reopened books';
      reference = 'period';
      tx.set(policy, { through: input.through, revision: input.revision + 1 });
      logChange(tx, business, { actor: uid, action, reference, reason: input.reason, label: input.through ?? 'All dates open',
        before: { through: lock.get('through') ?? null }, after: { through: input.through } });
    } else if (input.action === 'review') {
      const latest = business.collection('_health').doc('latest');
      const snapshot = await tx.get(latest);
      const issue = snapshot.get('report.issues')?.[input.index];
      const path = 'reviews.' + input.index;
      const before = snapshot.get(path) ?? null;
      if (!issue || snapshot.get('report.asOf') !== input.asOf || (before?.id ?? null) !== input.previous || snapshot.get('lease')) throw conflict();
      action = input.resolved ? 'Resolved finding' : 'Reopened finding';
      reference = issue.reference;
      const after = { id: input.requestId, resolved: input.resolved, reason: input.reason, at: new Date().toISOString() };
      tx.update(latest, { [path]: after });
      logChange(tx, business, { actor: uid, action, reference, reason: input.reason, label: issue.area + ' · ' + reference,
        before, after: { ...after, issue, asOf: input.asOf } });
    } else {
      const [event, used] = await tx.getAll(events.doc(input.eventId), actions.doc('used-' + input.eventId));
      if (!event.exists || used.exists) throw conflict();
      action = 'Approved correction';
      reference = event.get('reference');
      await recover(tx, business, uid, input, event.data()!);
      tx.create(used.ref, { requestId: input.requestId });
    }
    writeBusinessAudit(tx, business, { actor: uid, action, reference, outcome: 'accepted', detail: input.reason });
    tx.create(receipt, { signature });
    return { ok: true };
  });
}
