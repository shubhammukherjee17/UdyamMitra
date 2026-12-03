import { z } from 'zod';
import { invoiceLine, invoicePayment, invoiceTotals } from '@/lib/sales/invoice';
import type { ClinicAuditLog, ClinicBill, ClinicPaymentRecord, ClinicStockAdjustment, Patient } from '@/types/clinic';

const id = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
const name = z.string().trim().min(1).max(200);
const money = z.number().min(0).max(1_000_000_000);
const lineInput = z.object({
  id, itemId: id.optional(), name,
  type: z.enum(['service', 'medicine', 'consumable']),
  quantity: z.number().positive().max(1_000_000),
  unitPrice: money, discount: money, taxRate: z.number().min(0).max(100),
}).strict();

export const clinicBillInput = z.object({
  requestId: z.uuid(),
  date: z.iso.date(),
  patient: z.union([
    z.object({ id }).strict(),
    z.object({
      name, phone: z.string().trim().min(1).max(40), age: z.number().int().min(0).max(150),
      gender: z.enum(['Male', 'Female', 'Other']),
    }).strict(),
  ]),
  doctorId: id.optional(),
  items: z.array(lineInput).min(1).max(100),
  overallDiscount: money,
  amountPaid: z.union([money, z.literal('full')]),
  paymentMethod: z.enum(['Cash', 'UPI', 'Credit Card', 'Debit Card', 'Bank Transfer', 'Cheque', 'Other']),
  transactionRef: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(2000).optional(),
}).strict();

export const clinicBillRequest = clinicBillInput.extend({ businessId: id });
export type ClinicBillInput = z.infer<typeof clinicBillInput>;
export type ClinicBillRequest = z.infer<typeof clinicBillRequest>;
export type ClinicStockBalance = { id: string; currentStock: number };
export type ClinicBillResult = {
  bill: ClinicBill;
  patient?: Patient;
  inventory: ClinicStockBalance[];
  payment?: ClinicPaymentRecord;
  movements: ClinicStockAdjustment[];
  audit?: ClinicAuditLog;
};

export function clinicBillLine(line: Pick<z.infer<typeof lineInput>, 'quantity' | 'unitPrice' | 'discount' | 'taxRate'>) {
  return invoiceLine({ ...line, rate: line.unitPrice });
}

export function clinicBillTotals(items: ClinicBillInput['items'], overallDiscount: number) {
  const amounts = items.map((line, index) => {
    try {
      return clinicBillLine(line);
    } catch (error) {
      throw new Error(`Line ${index + 1}. ${(error as Error).message}`);
    }
  });
  const totals = invoiceTotals(amounts);
  const overallCents = Math.round(overallDiscount * 100);
  if (!Number.isSafeInteger(overallCents) || overallDiscount < 0 ||
    Math.abs(overallDiscount - overallCents / 100) > 1e-12 ||
    overallCents > Math.round((totals.subTotal - totals.discountTotal) * 100)) {
    throw new Error('Enter a bill discount with up to two decimals that does not exceed the net subtotal.');
  }
  const totalCents = totals.totalCents - overallCents;
  const taxCents = amounts.reduce((sum, line) => sum + line.tax, 0);
  const cgstCents = Math.floor(taxCents / 2);
  return {
    items: items.map((line, index) => ({
      ...line, taxAmount: amounts[index].tax / 100,
      totalAmount: (amounts[index].net + amounts[index].tax) / 100,
    })),
    amounts: {
      subtotal: totals.subTotal,
      discountTotal: (Math.round(totals.discountTotal * 100) + overallCents) / 100,
      taxTotal: totals.taxAmountTotal, cgstTotal: cgstCents / 100,
      sgstTotal: (taxCents - cgstCents) / 100, igstTotal: 0, grandTotal: totalCents / 100,
    },
    totalCents,
  };
}

export function clinicBillPayment(amount: ClinicBillInput['amountPaid'], totalCents: number) {
  const { amountPaid } = invoicePayment(amount === 'full' ? totalCents / 100 : amount, totalCents);
  const balanceDue = (totalCents - Math.round(amountPaid * 100)) / 100;
  return { amountPaid, balanceDue, paymentStatus: balanceDue === 0 ? 'paid' as const :
    amountPaid > 0 ? 'partially_paid' as const : 'pending' as const };
}
