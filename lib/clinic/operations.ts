import { z } from 'zod';
import { invoiceLine, invoiceTotals } from '@/lib/sales/invoice';
import type { ClinicAuditLog, ClinicExpense, ClinicInventoryItem, ClinicPurchaseBill, ClinicStockAdjustment, ClinicSupplier } from '@/types/clinic';

const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const name = z.string().trim().min(1).max(200);
const note = z.string().trim().max(2000).optional();
const money = z.number().min(0).max(1_000_000_000);
const quantity = z.number().positive().max(1_000_000);
const method = z.enum(['Cash', 'UPI', 'Credit Card', 'Debit Card', 'Bank Transfer', 'Cheque', 'Other']);
export const clinicInventoryCategory = z.enum(['Tablets', 'Capsules', 'Syrups', 'Injections', 'Ointments', 'Consumables', 'Equipment', 'Diagnostics', 'Other']);
export const clinicExpenseCategory = z.enum(['Medicines', 'Medical Supplies', 'Equipment', 'Rent', 'Electricity', 'Internet', 'Staff Salaries', 'Doctor Payouts', 'Maintenance', 'Cleaning', 'Marketing', 'Software', 'Professional Fees', 'Transportation', 'Miscellaneous']);

const purchaseLine = z.object({
  id, itemId: id.optional(), itemName: name, category: clinicInventoryCategory,
  batchNumber: z.string().trim().max(100), expiryDate: z.union([z.iso.date(), z.literal('')]),
  quantity, unit: name, unitPrice: money, taxRate: z.number().min(0).max(100),
}).strict();

const purchase = z.object({
  supplierId: id, invoiceNumber: name, invoiceDate: z.iso.date(),
  items: z.array(purchaseLine).min(1).max(50),
  amountPaid: z.union([money, z.literal('full')]), paymentMethod: method, notes: note,
}).strict();
const adjustment = z.object({
  itemId: id, type: z.enum(['add', 'reduce']), quantity,
  reason: z.enum(['Purchase', 'Sale', 'Damaged', 'Expired', 'Audit Correction', 'Return', 'Other']), notes: note,
}).strict();
const expense = z.object({
  date: z.iso.date(), category: clinicExpenseCategory, amount: money.positive(), paymentMethod: method,
  paidTo: name, receiptNumber: z.string().trim().max(100).optional(), notes: note,
}).strict();
const common = { businessId: id, requestId: z.uuid() };
export const clinicOperationRequest = z.discriminatedUnion('operation', [
  z.object({ ...common, operation: z.literal('purchase'), data: purchase }).strict(),
  z.object({ ...common, operation: z.literal('adjustment'), data: adjustment }).strict(),
  z.object({ ...common, operation: z.literal('expense'), data: expense }).strict(),
]);

export type ClinicOperationRequest = z.infer<typeof clinicOperationRequest>;
export type ClinicOperationInput = Omit<ClinicOperationRequest, 'businessId'>;
export type ClinicOperationResult = {
  audit: ClinicAuditLog;
  inventory: ClinicInventoryItem[];
  movements: ClinicStockAdjustment[];
  supplier?: ClinicSupplier;
  purchase?: ClinicPurchaseBill;
  expense?: ClinicExpense;
};

export function clinicPurchaseAmounts(items: Pick<z.infer<typeof purchaseLine>, 'quantity' | 'unitPrice' | 'taxRate'>[]) {
  const lines = items.map(item => invoiceLine({ quantity: item.quantity, rate: item.unitPrice, taxRate: item.taxRate, discount: 0 }));
  return { lines, ...invoiceTotals(lines) };
}
