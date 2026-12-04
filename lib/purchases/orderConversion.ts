import type { CollectionReference, Transaction as FirestoreTransaction } from 'firebase-admin/firestore';
import type { Transaction } from '@/types';
import { isPostedTransaction, isPurchaseDraft } from '@/lib/parties/ledger';
import { quantityUnits } from '@/lib/sales/invoice';
import { SaleError } from '@/lib/sales/server';
import { orderLineKey, orderQuantities } from '@/lib/purchases/orderProgress';

type OrderLine = Pick<Transaction['items'][number], 'itemId' | 'quantity' | 'orderLineIndex'> & { name?: string };
type BillLines = { partyId: string; vendorName?: string; items: OrderLine[] };

function lineQuantities(lines: OrderLine[], indexed: boolean) {
  const quantities = new Map<string, number>();
  for (const line of lines) {
    const key = indexed ? JSON.stringify([line.orderLineIndex, orderLineKey(line)]) : orderLineKey(line);
    quantities.set(key, (quantities.get(key) ?? 0) + quantityUnits(line.quantity));
  }
  return quantities;
}

function requireMatchingVendor(source: Pick<Transaction, 'partyId' | 'partyName'>, bill: BillLines) {
  if (source.partyId !== bill.partyId ||
    (bill.partyId === 'walk-in' && source.partyName?.trim() !== bill.vendorName)) {
    throw new SaleError(409, 'The vendor must match the purchase order.');
  }
}

export function requireOrderQuantities(source: Pick<Transaction, 'partyId' | 'partyName' | 'items'>, bill: BillLines) {
  requireMatchingVendor(source, bill);
  const indexed = source.items.some(line => line.orderLineIndex !== undefined);
  if (indexed && new Set(bill.items.map(line => line.orderLineIndex)).size !== bill.items.length) {
    throw new SaleError(409, 'Keep the original received lines when editing this bill.');
  }
  let matches = false;
  try {
    const expected = lineQuantities(source.items, indexed);
    const actual = lineQuantities(bill.items, indexed);
    matches = expected.size === actual.size && [...expected].every(([key, quantity]) => actual.get(key) === quantity);
  } catch {
    throw new SaleError(409, 'The purchase order has invalid item quantities.');
  }
  if (!matches) throw new SaleError(409, 'The bill must include the items and quantities from the purchase order.');
}

export async function readOrderConversion(tx: FirestoreTransaction, records: CollectionReference, orderId: string) {
  const ref = records.doc(orderId);
  const snapshot = await tx.get(ref);
  const order = { ...snapshot.data(), id: snapshot.id } as Transaction;
  if (order.type !== 'purchase_order' || !['draft', 'sent', 'partially_billed', 'fully_billed'].includes(order.status)) {
    throw new SaleError(409, 'This purchase order is unavailable for billing.');
  }

  // Check reverse links as older versions could post the bill before updating the order.
  const bills = await tx.get(records.where('linkedPurchaseBillId', '==', orderId));
  const linked = bills.docs.map(doc => ({ ...doc.data(), id: doc.id } as Transaction))
    .filter(row => row.type === 'purchase_invoice');
  const firstBill = linked.find(bill => bill.id === order.linkedPurchaseBillId) ?? linked[0];
  if ((!order.orderReceivedUnits && linked.length > 1) ||
    (order.linkedPurchaseBillId && !linked.some(bill => bill.id === order.linkedPurchaseBillId))) {
    throw new SaleError(409, 'This purchase order has conflicting bill links. Review its existing bills before converting.');
  }
  if ((!firstBill && order.status === 'fully_billed') || linked.some(bill => !isPurchaseDraft(bill) && !isPostedTransaction(bill))) {
    throw new SaleError(409, 'This purchase order needs its existing bill reviewed before it can be converted.');
  }
  let progress;
  try {
    progress = orderQuantities(order);
    if (!progress.ordered.length) throw new Error();
  } catch {
    throw new SaleError(409, 'This purchase order has invalid received or ordered quantities.');
  }
  if (order.orderReceivedUnits) {
    if (!firstBill || linked.some(isPurchaseDraft) || !progress.received.some(Boolean) ||
      order.status !== (progress.remaining.some(Boolean) ? 'partially_billed' : 'fully_billed')) {
      throw new SaleError(409, 'This purchase order has inconsistent fulfillment records.');
    }
  } else if (order.status === 'partially_billed') {
    throw new SaleError(409, 'This purchase order has inconsistent fulfillment records.');
  } else if (firstBill && isPostedTransaction(firstBill)) {
    requireOrderQuantities(order, { ...firstBill, vendorName: firstBill.partyName?.trim() });
    progress.received = progress.ordered;
    progress.remaining = progress.ordered.map(() => 0);
  }

  return {
    order, firstBill, ref, linked, ...progress, complete: !progress.remaining.some(Boolean),
    legacyDraft: firstBill && isPurchaseDraft(firstBill) ? firstBill : undefined,
  };
}

type Conversion = Awaited<ReturnType<typeof readOrderConversion>>;

export function requireUniqueOrderBillNumber(bills: Transaction[], number: string, exceptId?: string) {
  if (bills.some(row => row.id !== exceptId && row.type === 'purchase_invoice' && isPostedTransaction(row) &&
    row.number?.trim().toUpperCase() === number.toUpperCase())) {
    throw new SaleError(409, 'A bill with this number is already posted for the order.');
  }
}

export function planOrderReceipt(conversion: Conversion, bill: BillLines & { number: string }, orderRevision?: number) {
  requireMatchingVendor(conversion.order, bill);
  if (orderRevision === undefined) {
    if (conversion.received.some(Boolean) || bill.items.some(line => line.orderLineIndex !== undefined)) {
      throw new SaleError(409, 'Reload the order before posting a partial receipt.');
    }
    requireOrderQuantities(conversion.order, bill);
    return conversion.ordered;
  }
  if (orderRevision !== (conversion.order.purchaseRevision ?? 0)) {
    throw new SaleError(409, 'The order has changed. Reopen it to see the current quantities.');
  }
  requireUniqueOrderBillNumber(conversion.linked, bill.number);
  const received = [...conversion.received];
  const seen = new Set<number>();
  for (const line of bill.items) {
    const index = line.orderLineIndex;
    const original = index === undefined ? undefined : conversion.order.items[index];
    if (index === undefined || !original || seen.has(index) || orderLineKey(line) !== orderLineKey(original)) {
      throw new SaleError(409, 'Each bill line must match a different original order line.');
    }
    seen.add(index);
    const units = quantityUnits(line.quantity);
    if (units > conversion.remaining[index]) {
      throw new SaleError(409, `Line ${index + 1} exceeds the remaining order quantity.`);
    }
    received[index] += units;
  }
  return received;
}

export function recordOrderReceipt(tx: FirestoreTransaction, conversion: Conversion, billId: string, received: number[], now: string) {
  const { order, ref, firstBill, ordered } = conversion;
  const status = ordered.every((units, index) => received[index] === units) ? 'fully_billed' as const : 'partially_billed' as const;
  const updates = {
    status, linkedPurchaseBillId: firstBill?.id ?? billId,
    orderReceivedUnits: received, purchaseRevision: (order.purchaseRevision ?? 0) + 1, lastModifiedAt: now,
  };
  tx.update(ref, updates);
  return { ...order, ...updates };
}
