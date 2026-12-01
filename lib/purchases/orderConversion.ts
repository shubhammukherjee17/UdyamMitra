import type { CollectionReference, Transaction as FirestoreTransaction } from 'firebase-admin/firestore';
import type { Transaction } from '@/types';
import { isPostedTransaction, isPurchaseDraft } from '@/lib/parties/ledger';
import { quantityUnits } from '@/lib/sales/invoice';
import { SaleError } from '@/lib/sales/server';

type OrderLine = Pick<Transaction['items'][number], 'itemId' | 'quantity'> & { name?: string };

function lineQuantities(lines: OrderLine[]) {
  const quantities = new Map<string, number>();
  for (const line of lines) {
    const key = line.itemId && line.itemId !== 'walk-in' ? line.itemId : `custom:${line.name?.trim() ?? ''}`;
    quantities.set(key, (quantities.get(key) ?? 0) + quantityUnits(line.quantity));
  }
  return quantities;
}

export function requireOrderQuantities(
  source: Pick<Transaction, 'partyId' | 'partyName' | 'items'>,
  bill: { partyId: string; vendorName?: string; items: OrderLine[] },
) {
  if (source.partyId !== bill.partyId ||
    (bill.partyId === 'walk-in' && source.partyName?.trim() !== bill.vendorName)) {
    throw new SaleError(409, 'The vendor must match the purchase order.');
  }
  let matches = false;
  try {
    const expected = lineQuantities(source.items);
    const actual = lineQuantities(bill.items);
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
  if (order.type !== 'purchase_order' || !['draft', 'sent', 'fully_billed'].includes(order.status)) {
    throw new SaleError(409, 'This purchase order is unavailable for billing.');
  }

  // Check reverse links as older versions could post the bill before updating the order.
  const bills = await tx.get(records.where('linkedPurchaseBillId', '==', orderId));
  const linked = bills.docs.map(doc => ({ ...doc.data(), id: doc.id } as Transaction))
    .filter(row => row.type === 'purchase_invoice');
  if (linked.length > 1 || (order.linkedPurchaseBillId && order.linkedPurchaseBillId !== linked[0]?.id)) {
    throw new SaleError(409, 'This purchase order has conflicting bill links. Review its existing bills before converting.');
  }
  const bill = linked[0];
  if ((!bill && order.status === 'fully_billed') || (bill && !isPurchaseDraft(bill) && !isPostedTransaction(bill))) {
    throw new SaleError(409, 'This purchase order needs its existing bill reviewed before it can be converted.');
  }

  return { order, bill, ref };
}

export function markOrderBilled(tx: FirestoreTransaction, conversion: Awaited<ReturnType<typeof readOrderConversion>>, billId: string, now: string) {
  const { order, ref } = conversion;
  if (order.status === 'fully_billed' && order.linkedPurchaseBillId === billId) return order;
  const updates = { status: 'fully_billed' as const, linkedPurchaseBillId: billId, lastModifiedAt: now };
  tx.update(ref, updates);
  return { ...order, ...updates };
}
