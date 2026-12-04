import type { Transaction, TransactionItem } from '@/types';
import { quantityUnits } from '@/lib/sales/invoice';
import { isPostedTransaction, isPurchaseDraft } from '@/lib/parties/ledger';

export function orderLineKey(line: { itemId: string; name?: string }) {
  return line.itemId && line.itemId !== 'walk-in' ? line.itemId : `custom:${line.name?.trim() ?? ''}`;
}

export function orderQuantities(order: Pick<Transaction, 'items' | 'orderReceivedUnits'>) {
  const ordered = order.items.map(line => quantityUnits(line.quantity));
  const received = order.orderReceivedUnits ?? ordered.map(() => 0);
  if (received.length !== ordered.length || received.some((units, index) =>
    !Number.isSafeInteger(units) || units < 0 || units > ordered[index])) {
    throw new Error('The order has inconsistent received quantities.');
  }
  return { ordered, received, remaining: ordered.map((units, index) => units - received[index]) };
}

export function orderProgress(order: Transaction, records: Transaction[]) {
  const linked = records.filter(row => row.type === 'purchase_invoice' && row.linkedPurchaseBillId === order.id);
  const bills = linked.filter(isPostedTransaction).sort((a, b) => a.date?.localeCompare(b.date ?? '') || a.id.localeCompare(b.id));
  const legacyDraft = !order.orderReceivedUnits && linked.length === 1 && isPurchaseDraft(linked[0]);
  const canReceive = ['draft', 'sent', 'partially_billed'].includes(order.status) || (order.status === 'fully_billed' && legacyDraft);
  try {
    const { ordered, received, remaining } = orderQuantities(order);
    const legacyFull = !order.orderReceivedUnits && bills.length === 1;
    const legacyConflict = !order.orderReceivedUnits && (linked.length > 1 || order.status === 'partially_billed' ||
      (order.status === 'fully_billed' && !legacyFull && !legacyDraft));
    if (legacyConflict) throw new Error();
    return {
      bills, canReceive: !legacyFull && canReceive && remaining.some(units => units > 0),
      lines: order.items.map((line, index) => ({
        line, ordered: ordered[index], received: legacyFull ? ordered[index] : received[index], remaining: legacyFull ? 0 : remaining[index],
      })),
    };
  } catch {
    return { bills, canReceive: false, lines: [] };
  }
}

export function remainingOrderLines(order: Transaction): TransactionItem[] {
  const { ordered, received, remaining } = orderQuantities(order);
  return order.items.flatMap((line, index) => remaining[index] ? [{
    ...line, orderLineIndex: index, quantity: remaining[index] / 1_000_000,
    discount: partialOrderDiscount(line.discount, ordered[index], received[index], remaining[index]),
  }] : []);
}

export function partialOrderDiscount(discount: number, ordered: number, received: number, next: number) {
  const paise = BigInt(Number.isFinite(discount) ? Math.round(discount * 100) : 0);
  const total = BigInt(ordered);
  const prorate = (units: number) => (paise * BigInt(units) + total / BigInt(2)) / total;
  return Number(prorate(received + next) - prorate(received)) / 100;
}
