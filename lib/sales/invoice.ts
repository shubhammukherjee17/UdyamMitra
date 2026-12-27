import { z } from 'zod';

const id = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
const date = z.iso.date();
const money = z.number().min(0).max(1_000_000_000);
const maxLines = 100;
export const invoiceLineInput = z.object({
  itemId: id, quantity: z.number().positive().max(1_000_000),
  rate: money, discount: money, taxRate: z.number().min(0).max(100),
}).strict();
export const saleRequest = z.object({
  businessId: id, requestId: z.uuid(), invoiceId: id.optional(), revision: z.number().int().nonnegative().optional(),
  number: z.string().trim().min(1).max(100), date, dueDate: date.optional(),
  partyId: id, customerName: z.string().trim().max(200).optional(),
  customerPhone: z.string().trim().max(100).optional(), customerAddress: z.string().trim().max(2000).optional(),
  items: z.array(invoiceLineInput).min(1).max(maxLines),
  amountPaid: money,
}).strict();

export type SaleRequest = z.infer<typeof saleRequest>;
export const quotationRequest = z.discriminatedUnion('action', [
  saleRequest.omit({ invoiceId: true, revision: true, amountPaid: true, dueDate: true }).extend({ action: z.literal('create') }),
  z.strictObject({ action: z.literal('accept'), businessId: id, quotationId: id }),
  z.strictObject({ action: z.literal('convert'), businessId: id, quotationId: id, requestId: z.uuid(), date }),
]);
export type QuotationRequest = z.infer<typeof quotationRequest>;
export type QuotationConversion = Extract<QuotationRequest, { action: 'convert' }>;
type Line = Pick<SaleRequest['items'][number], 'quantity' | 'rate' | 'discount' | 'taxRate'>;

function scaled(value: number, scale: number, label: string) {
  const integer = Math.round(value * scale);
  if (!Number.isSafeInteger(integer) || Math.abs(value - integer / scale) > 1e-12) {
    throw new Error(`${label} has too many decimal places or is too large.`);
  }
  return integer;
}

export function quantityUnits(value: number) {
  if (!Number.isFinite(value) || value <= 0) throw new Error('Quantity must be positive.');
  const units = scaled(value, 1_000_000, 'Quantity');
  if (units <= 0) throw new Error('Quantity must be at least 0.000001.');
  return units;
}

function roundRatio(numerator: bigint, denominator: number) {
  return Number((numerator + BigInt(denominator / 2)) / BigInt(denominator));
}

export function invoiceLine(line: Line) {
  const quantity = quantityUnits(line.quantity);
  if (line.rate < 0 || line.discount < 0 || line.taxRate < 0 || line.taxRate > 100) {
    throw new Error('Enter a valid rate, discount, and tax percentage.');
  }
  const gross = roundRatio(BigInt(quantity) * BigInt(scaled(line.rate, 100, 'Rate')), 1_000_000);
  if (!Number.isSafeInteger(gross)) throw new Error('Invoice line total is too large.');
  const discount = scaled(line.discount, 100, 'Discount');
  if (discount > gross) throw new Error('The discount cannot exceed the line subtotal.');
  const net = gross - discount;
  const tax = roundRatio(BigInt(net) * BigInt(scaled(line.taxRate, 100, 'Tax rate')), 10_000);
  return { gross, discount, net, tax };
}

// Preserve the existing invoice document convention for an odd paise.
export function splitLocalTax(taxPaise: number) {
  const cgst = Math.floor(taxPaise / 2);
  return { cgst, sgst: taxPaise - cgst };
}

export function invoiceTotals(lines: ReturnType<typeof invoiceLine>[]) {
  const sums = lines.reduce((total, line) => ({
    gross: total.gross + line.gross, discount: total.discount + line.discount, tax: total.tax + line.tax,
  }), { gross: 0, discount: 0, tax: 0 });
  const total = sums.gross - sums.discount + sums.tax;
  if (![sums.gross, sums.discount, sums.tax, total].every(Number.isSafeInteger)) {
    throw new Error('Invoice total is too large.');
  }
  return {
    subTotal: sums.gross / 100, discountTotal: sums.discount / 100,
    taxAmountTotal: sums.tax / 100, grandTotal: total / 100, totalCents: total,
  };
}

export function invoicePayment(amount: number, totalCents: number) {
  const paid = scaled(amount, 100, 'Amount paid');
  if (paid < 0 || paid > totalCents) throw new Error('Amount paid must be between zero and the invoice total.');
  return { amountPaid: paid / 100, status: paid > 0 && paid === totalCents ? 'paid' as const
    : paid > 0 ? 'partially_paid' as const : 'unpaid' as const };
}
