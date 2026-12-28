import { runPosting } from '@/lib/transactions/runPosting';
import { logChange, requireOpen, version } from '@/lib/finance/history';
import { purchaseIndexRef, writePurchases, type PurchaseAmounts } from '@/lib/purchases/purchaseIndex';
import { createHash } from 'node:crypto';
import { numberIdentity, reserveNumber } from '@/lib/transactions/documentNumber';
import { itemDisplayName } from '@/lib/inventory/catalog';
import type { Firestore, Transaction as FirestoreTransaction } from 'firebase-admin/firestore';
import type { Item, Party, Transaction } from '@/types';
import { invoiceLine, invoicePayment, invoiceTotals, quantityUnits } from '@/lib/sales/invoice';
import { invoicePaymentEntry } from '@/lib/sales/payment';
import { requireLedgerEdit, SaleError } from '@/lib/sales/server';
import { planInventoryOperation } from '@/lib/inventory/stock';
import type { PurchaseRequest } from '@/lib/purchases/bill';
import { isEditablePurchaseBill, isPostedTransaction, isPurchaseDraft } from '@/lib/parties/ledger';
import { planOrderReceipt, readOrderConversion, recordOrderReceipt, requireOrderQuantities, requireUniqueOrderBillNumber } from '@/lib/purchases/orderConversion';
import { requireDirectPosting, writeBusinessAudit } from '@/lib/approvals/audit';

type Bill = Omit<Transaction, 'id'> & { stockPosting?: Record<string, number> };

export async function savePurchaseBill(db: Firestore, uid: string, input: PurchaseRequest,
  approval?: { tx: FirestoreTransaction; actor: string; correction?: { source: string; reason: string } }): Promise<{
  invoice: Transaction; payment?: Transaction; order?: Transaction; alreadyBilled?: boolean;
}> {
  const business = db.collection('businesses').doc(input.businessId);
  const records = business.collection('transactions');
  const receipt = business.collection('_purchaseRequests').doc(input.requestId);
  const paymentRef = records.doc(`pay-${input.requestId}`);
  const signature = createHash('sha256').update(JSON.stringify({ uid, ...input })).digest('hex');
  const now = new Date().toISOString();
  const billDate = new Date(input.date).toISOString();
  let amounts, totals, payment;
  try {
    amounts = input.items.map(invoiceLine);
    totals = invoiceTotals(amounts);
    payment = invoicePayment(input.amountPaid, totals.totalCents);
  } catch (error) {
    throw new SaleError(400, (error as Error).message);
  }

  const write = async (tx: FirestoreTransaction) => {
    await requireLedgerEdit(tx, business, uid, 'purchases');
    let billRef = records.doc(input.billId ?? input.requestId);
    const [requestSnapshot, original] = await tx.getAll(receipt, billRef);
    if (requestSnapshot.exists) {
      if (requestSnapshot.get('signature') !== signature) throw new SaleError(409, 'This purchase request was already used.');
      billRef = records.doc(requestSnapshot.get('billId'));
    }
    let prior = (billRef.id === original.id ? original : await tx.get(billRef)).data() as Bill | undefined;
    if (requestSnapshot.exists) {
      if (prior?.type !== 'purchase_invoice') {
        throw new SaleError(409, 'This purchase request was already used.');
      }
      const paid = requestSnapshot.get('hasPayment') ? (await tx.get(paymentRef)).data() : undefined;
      const orderDoc = prior.linkedPurchaseBillId ? await tx.get(records.doc(prior.linkedPurchaseBillId)) : null;
      const order = orderDoc?.get('type') === 'purchase_order' ? { ...orderDoc.data(), id: orderDoc.id } as Transaction : undefined;
      return { invoice: { ...prior, id: billRef.id }, ...(paid ? { payment: { ...paid, id: paymentRef.id } as Transaction } : {}),
        ...(order ? { order } : {}) };
    }
    if (!approval) await requireDirectPosting(tx, business, uid, input.requestId);
    if (input.billId) {
      if (prior?.type !== 'purchase_invoice') throw new SaleError(404, 'Purchase bill not found.');
      if (!isEditablePurchaseBill(prior)) {
        throw new SaleError(409, 'Only unpaid, active purchase bills can be edited.');
      }
      if (input.revision !== (prior.purchaseRevision ?? 0)) throw new SaleError(409, 'The bill changed. Reload it before editing.');
      if (input.orderId && prior.linkedPurchaseBillId !== input.orderId) throw new SaleError(409, 'The bill belongs to a different order.');
    } else if (prior) {
      throw new SaleError(409, 'This purchase request was already used.');
    }

    const orderId = prior?.linkedPurchaseBillId ?? input.orderId;
    const conversion = orderId && (!prior || isPurchaseDraft(prior)) ? await readOrderConversion(tx, records, orderId) : null;
    if (conversion?.complete && conversion.firstBill && isPostedTransaction(conversion.firstBill)) {
      if (input.orderRevision !== undefined) throw new SaleError(409, 'The order is fully received. Open the order to view its bills.');
      const order = conversion.order.orderReceivedUnits ? conversion.order
        : recordOrderReceipt(tx, conversion, conversion.firstBill.id, conversion.received, now);
      return { invoice: conversion.firstBill, order, alreadyBilled: true };
    }
    if (conversion?.legacyDraft && !prior) {
      billRef = records.doc(conversion.legacyDraft.id);
      prior = (await tx.get(billRef)).data() as Bill;
    }
    if (input.orderRevision !== undefined && !conversion) {
      throw new SaleError(400, 'An order revision is only used when receiving an order.');
    }
    const editingIndexedBill = prior?.items?.some(line => line.orderLineIndex !== undefined);
    if (!conversion && (!orderId || !editingIndexedBill) && input.items.some(line => line.orderLineIndex !== undefined)) {
      throw new SaleError(400, 'Order lines require a purchase order.');
    }
    const receiptQuantities = conversion ? planOrderReceipt(conversion, input, input.orderRevision) : undefined;
    if (!conversion && orderId && prior) {
      requireOrderQuantities(prior, input);
      if (input.number.toUpperCase() !== prior.number?.trim().toUpperCase()) {
        const linked = await tx.get(records.where('linkedPurchaseBillId', '==', orderId));
        requireUniqueOrderBillNumber(linked.docs.map(doc => ({ ...doc.data(), id: doc.id } as Transaction)), input.number, billRef.id);
      }
    }

    await requireOpen(tx, business, input.date, ...(prior && !isPurchaseDraft(prior) ? [prior.date] : []));
    const vendor = input.partyId === 'walk-in' ? null
      : (await tx.get(business.collection('parties').doc(input.partyId))).data() as Party | undefined;
    if (input.partyId !== 'walk-in' && vendor?.type !== 'vendor') throw new SaleError(400, 'Choose an existing vendor.');

    const index = await tx.get(purchaseIndexRef(business, billRef.id));
    const legacyPosted = Boolean(prior && !isPurchaseDraft(prior) && !prior.stockPosting);
    const units = new Map<string, number>();
    for (const { itemId, quantity } of input.items) {
      if (itemId) units.set(itemId, (units.get(itemId) ?? 0) + quantityUnits(quantity));
    }
    if (legacyPosted && prior) {
      const oldUnits = new Map<string, number>();
      for (const { itemId, quantity } of prior.items ?? []) {
        if (itemId && itemId !== 'walk-in') oldUnits.set(itemId, (oldUnits.get(itemId) ?? 0) + Math.round(quantity * 1_000_000));
      }
      if (oldUnits.size !== units.size || [...oldUnits].some(([id, quantity]) => units.get(id) !== quantity)) {
        throw new SaleError(409, 'Stock quantities on older bills cannot be changed because their original stock receipts could not be verified.');
      }
    }
    const itemIds = [...new Set([...units.keys(), ...Object.keys(prior?.stockPosting ?? {})])];
    const itemDocs = itemIds.length ? await tx.getAll(...itemIds.map((id) => business.collection('items').doc(id))) : [];
    const items = new Map(itemDocs.flatMap((doc) => doc.exists ? [[doc.id, { ...doc.data(), id: doc.id } as Item]] : []));
    await reserveNumber(tx, business, billRef.id, { ...input, partyName: vendor?.name || input.vendorName }, true, prior);
    const billItems = input.items.map(({ itemId, name, orderLineIndex, ...line }, index) => {
      const item = items.get(itemId);
      const oldLine = itemId ? prior?.items?.find((row) => row.itemId === itemId) : undefined;
      if (itemId && !item && (!legacyPosted || !oldLine)) throw new SaleError(400, `Line ${index + 1}. This inventory item is unavailable.`);
      const { net, tax } = amounts[index];
      const unit = oldLine?.unit || item?.unit;
      return { ...line, itemId, name: oldLine?.name ?? (item ? itemDisplayName(item) : name ?? 'Item'), ...(unit ? { unit } : {}),
        ...(orderLineIndex !== undefined ? { orderLineIndex } : {}),
        netAmount: net / 100, taxAmount: tax / 100, totalAmount: (net + tax) / 100 };
    });
    const posting = new Map<string, number>();
    if (!legacyPosted) {
      for (const doc of itemDocs) {
        const item = items.get(doc.id);
        const previous = prior?.stockPosting;
        const received = previous && Object.hasOwn(previous, doc.id) ? previous[doc.id] : 0;
        const desired = item?.type === 'product' || received > 0 ? units.get(doc.id) ?? 0 : 0;
        const delta = desired - received;
        if (desired > 0) posting.set(doc.id, desired);
        if (!delta) continue;
        if (!item) throw new SaleError(409, 'An item with received stock is unavailable.');
        const change = { godownId: '', type: delta > 0 ? 'add' as const : 'reduce' as const, quantity: Math.abs(delta) / 1_000_000 };
        try {
          const plan = planInventoryOperation(item, { kind: 'adjust', itemId: item.id, change, reason: 'Purchase Bill' });
          tx.update(doc.ref, { currentStock: plan.currentStock, stockByGodown: plan.stockByGodown, stockRevision: (item.stockRevision ?? 0) + 1 });
        } catch (error) {
          throw new SaleError(409, `${item.name}. ${(error as Error).message}`);
        }
        tx.create(business.collection('stock_adjustments').doc(`purchase-${input.requestId}-${doc.id}`), {
          ...change, godownId: null, itemId: doc.id, itemName: itemDisplayName(item), date: now,
          reason: 'Purchase Bill', notes: `Received for bill ${input.number}`, invoiceId: billRef.id,
        });
      }
    }

    const { subTotal, discountTotal, taxAmountTotal, grandTotal } = totals;
    const bill: Bill = {
      ...prior, type: 'purchase_invoice', number: input.number, date: billDate,
      partyId: input.partyId, partyName: vendor?.name || input.vendorName || 'Walk-in Vendor',
      customerPhone: vendor ? '' : input.vendorPhone ?? '', customerAddress: vendor ? '' : input.vendorAddress ?? '',
      items: billItems, subTotal, discountTotal, taxAmountTotal, grandTotal, ...payment,
      linkedPurchaseBillId: orderId ?? null,
      purchaseRevision: (prior?.purchaseRevision ?? 0) + 1, lastModifiedAt: now,
      ...(!legacyPosted ? { stockPosting: Object.fromEntries(posting) } : {}),
    };
    const initial = payment.amountPaid > 0 ? invoicePaymentEntry(
      bill, billRef.id, paymentRef.id, payment.amountPaid, prior && !isPurchaseDraft(prior) ? now : billDate, 'at_invoice', approval?.actor ?? uid,
    ) : null;
    tx.set(billRef, bill);
    logChange(tx, business, { actor: approval?.actor ?? uid, reference: billRef.id, label: bill.number,
      action: approval?.correction ? 'Restored bill' : prior ? 'Updated bill' : 'Posted bill',
      before: prior ? version(prior, true) : null, after: version(bill, true),
      ...(prior && !isPurchaseDraft(prior) && !bill.amountPaid ? { recovery: 'restore edit' as const } : {}),
      ...approval?.correction });
    writePurchases(tx, business, [{ row: { ...bill, id: billRef.id }, previous: index.data() as PurchaseAmounts | undefined }]);
    if (initial) tx.create(paymentRef, initial);
    tx.create(receipt, { signature, billId: billRef.id, hasPayment: Boolean(initial), date: now });
    const order = conversion && receiptQuantities ? recordOrderReceipt(tx, conversion, billRef.id, receiptQuantities, now) : undefined;
    writeBusinessAudit(tx, business, { actor: approval?.actor ?? uid, action: input.billId ? 'Updated purchase bill' : 'Posted purchase bill',
      reference: billRef.id, outcome: 'accepted', detail: bill.number ?? '' });
    return { invoice: { ...bill, id: billRef.id }, ...(initial ? { payment: { ...initial, id: paymentRef.id } } : {}),
      ...(order ? { order } : {}) };
  };
  if (approval) return write(approval.tx);
  const keys = ['purchase:' + input.requestId, 'document:' + (input.billId ?? input.requestId),
    'number:' + numberIdentity({ ...input, partyName: input.vendorName }, true).key];
  if (input.orderId) keys.push('document:' + input.orderId);
  for (const line of input.items) if (line.itemId) keys.push('stock:' + line.itemId);
  return runPosting(db, write, { workspace: business.id, keys });
}
