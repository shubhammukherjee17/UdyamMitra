import { format, isValid, parseISO } from 'date-fns';
import type { Expense, Transaction } from '@/types';
import { bookToday, isPostedTransaction, inventoryLoss, bookDay, moneyPaise, postedPaymentPaise } from '@/lib/parties/ledger';

type CashDirection = 'inflow' | 'outflow';
export type CashMovement = {
  expense?: boolean;
  collectionDue?: string;
  recordId: string;
  direction: CashDirection;
  day: string;
  paise: number;
  partyId?: string;
  itemIds: string[];
};

export function cashDay(date?: string, keepTimestamp = false) {
  const value = date ?? '';
  // Preserve the entered calendar date. Only collections represent a real instant.
  if (!keepTimestamp) return bookDay(value);
  const parsed = parseISO(value);
  return isValid(parsed) ? format(parsed, 'yyyy-MM-dd') : '';
}

// A collection is an instant. Attribute it to the same IST day in browser and server reports.
export function postingDay(row: Pick<Transaction, 'date' | 'paymentSource'>) {
  if (row.paymentSource !== 'collection' || !/(Z|[+-]\d\d:\d\d)$/.test(row.date)) return bookDay(row.date);
  const instant = parseISO(row.date);
  return isValid(instant) ? bookToday(instant) : '';
}

export function cashMovements(transactions: Transaction[], expenses: Expense[] = []): CashMovement[] {
  const posted = new Map(transactions.map(row => [row.id, row]));
  const linkedPaise = new Map<string, number>();
  const movements: CashMovement[] = [];
  for (const row of posted.values()) {
    if (row.type !== 'payment_in' && row.type !== 'payment_out') continue;
    if (!isPostedTransaction(row)) continue;
    const direction = row.type === 'payment_in' ? 'inflow' : 'outflow';
    const target = row.linkedInvoiceId ? posted.get(row.linkedInvoiceId) : undefined;
    const chargeType = direction === 'inflow' ? 'sale_invoice' : 'purchase_invoice';
    const charge = target?.type === chargeType && target.partyId === row.partyId ? target : undefined;
    if (charge && !isPostedTransaction(charge)) continue;
    const paise = moneyPaise(row.grandTotal);
    if (paise <= 0) continue;
    if (charge) linkedPaise.set(charge.id, (linkedPaise.get(charge.id) ?? 0) + paise);
    movements.push({
      recordId: row.id, direction, day: postingDay(row), paise,
      ...(charge?.dueDate && direction === 'inflow' && row.paymentSource === 'collection'
        ? { collectionDue: charge.dueDate } : {}),
      partyId: row.partyId, itemIds: (charge?.items ?? row.items ?? []).map(item => item.itemId),
    });
  }

  for (const row of posted.values()) {
    if (row.type !== 'sale_invoice' && row.type !== 'purchase_invoice') continue;
    if (!isPostedTransaction(row)) continue;
    // Older invoices can have a recorded payment without a separate receipt.
    const paise = postedPaymentPaise(row) - (linkedPaise.get(row.id) ?? 0);
    if (paise <= 0) continue;
    movements.push({
      recordId: row.id, direction: row.type === 'sale_invoice' ? 'inflow' : 'outflow',
      day: cashDay(row.date), paise, partyId: row.partyId, itemIds: (row.items ?? []).map(item => item.itemId),
    });
  }

  for (const expense of new Map(expenses.map(row => [row.id, row])).values()) {
    const paise = moneyPaise(expense.amount);
    if (inventoryLoss(expense) || paise <= 0) continue;
    movements.push({ recordId: expense.id, expense: true, direction: 'outflow', day: cashDay(expense.date), paise,
      partyId: expense.partyId, itemIds: [] });
  }
  return movements;
}

export function dailyCashTotals(movements: CashMovement[], days: string[]) {
  const byDay = new Map(days.map(day => [day, { incoming: 0, outgoing: 0 }]));
  for (const movement of movements) {
    if (!movement.day) continue;
    const bucket = byDay.get(movement.day);
    if (!bucket) continue;
    if (movement.direction === 'inflow') bucket.incoming += movement.paise;
    else bucket.outgoing += movement.paise;
  }
  return days.map(day => {
    const { incoming, outgoing } = byDay.get(day)!;
    return { inflows: incoming / 100, outflows: outgoing / 100, net: (incoming - outgoing) / 100 };
  });
}

export function cashTotals(movements: CashMovement[], filters: {
  start?: string; end?: string; partyId?: string; itemId?: string;
} = {}) {
  let inflows = 0;
  let outflows = 0;
  for (const row of movements) {
    if ((filters.start && row.day < filters.start) || (filters.end && (!row.day || row.day > filters.end))) continue;
    if (filters.partyId && filters.partyId !== 'all' && filters.partyId !== row.partyId) continue;
    if (filters.itemId && filters.itemId !== 'all' && !row.itemIds.includes(filters.itemId)) continue;
    if (row.direction === 'inflow') inflows += row.paise;
    else outflows += row.paise;
  }
  return { inflows: inflows / 100, outflows: outflows / 100, net: (inflows - outflows) / 100 };
}

export function visibleCashTotals(totals: ReturnType<typeof cashTotals>, visibility: { inflows: boolean; outflows: boolean }) {
  return {
    inflows: visibility.inflows ? totals.inflows : null,
    outflows: visibility.outflows ? totals.outflows : null,
    net: visibility.inflows && visibility.outflows ? totals.net : null,
  };
}
