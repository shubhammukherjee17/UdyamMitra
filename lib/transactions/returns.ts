import { z } from 'zod';
import type { Transaction, TransactionItem } from '@/types';
import { quantityUnits } from '@/lib/sales/invoice';

const id = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
export const returnRequest = z.strictObject({
  businessId: id, sourceId: id, requestId: z.uuid(),
  revision: z.number().int().nonnegative().optional(),
  side: z.enum(['sales', 'purchases']),
  date: z.iso.date(),
  reason: z.string().trim().max(500).optional(),
  lines: z.array(z.strictObject({ index: z.number().int().min(0).max(99), quantity: z.number().positive() })).min(1).max(100),
});
export type ReturnRequest = z.infer<typeof returnRequest>;

export function isReturnNote(row: Pick<Transaction, 'type'>) {
  return row.type === 'sales_credit_note' || row.type === 'purchase_debit_note';
}

export function returnCalendarDay() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function storedPaise(amount: number) {
  const paise = Math.round(amount * 100);
  if (!Number.isSafeInteger(paise) || paise < 0 || Math.abs(amount - paise / 100) > 1e-8) {
    throw new Error('The original line has invalid amounts.');
  }
  return paise;
}

function allocatedAmount(paise: number, prior: number, next: number, total: number) {
  const denominator = BigInt(total);
  const round = (units: number) => Number((BigInt(paise) * BigInt(units) + denominator / BigInt(2)) / denominator);
  return round(next) - round(prior);
}

export function calculateReturn(source: Transaction, selections: ReturnRequest['lines']) {
  const returnedUnits = source.items.map((_, index) => source.returnedUnits?.[index] ?? 0);
  const items: TransactionItem[] = [];
  let subtotal = 0, discountTotal = 0, taxAmountTotal = 0, grandTotal = 0;
  const seen = new Set<number>();

  for (const { index, quantity } of selections) {
    const line = source.items[index];
    if (!line || seen.has(index)) throw new Error('Choose each original line at most once.');
    seen.add(index);
    const original = quantityUnits(line.quantity);
    const units = quantityUnits(quantity);
    const prior = returnedUnits[index];
    const next = prior + units;
    if (!Number.isSafeInteger(prior) || prior < 0 || next > original) {
      throw new Error(`Line ${index + 1} exceeds the remaining return quantity.`);
    }
    returnedUnits[index] = next;
    const discount = allocatedAmount(storedPaise(line.discount), prior, next, original);
    const net = allocatedAmount(storedPaise(line.netAmount), prior, next, original);
    const tax = allocatedAmount(storedPaise(line.taxAmount), prior, next, original);
    if (storedPaise(line.totalAmount) !== storedPaise(line.netAmount) + storedPaise(line.taxAmount)) {
      throw new Error(`Line ${index + 1} has inconsistent original amounts.`);
    }
    subtotal += net + discount;
    discountTotal += discount;
    taxAmountTotal += tax;
    grandTotal += net + tax;
    const sourceCost = Math.round((line.quantity * (line.purchasePrice ?? 0) + Number.EPSILON) * 100);
    if (!Number.isSafeInteger(sourceCost) || sourceCost < 0) throw new Error('The original line has an invalid stock cost.');
    items.push({ ...line, quantity: units / 1_000_000, discount: discount / 100,
      ...(source.type === 'sale_invoice' ? { returnedCost: allocatedAmount(sourceCost, prior, next, original) / 100 } : {}),
      netAmount: net / 100, taxAmount: tax / 100, totalAmount: (net + tax) / 100 });
  }
  if (![subtotal, discountTotal, taxAmountTotal, grandTotal].every(Number.isSafeInteger)) throw new Error('The return total is too large.');
  return { returnedUnits, items, subTotal: subtotal / 100, discountTotal: discountTotal / 100,
    taxAmountTotal: taxAmountTotal / 100, grandTotal: grandTotal / 100 };
}
