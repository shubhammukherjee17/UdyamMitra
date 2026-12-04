import { z } from 'zod';

const id = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
const fields = { businessId: id };

export const recordExpenseRequest = z.object({
  ...fields, action: z.literal('record'), requestId: z.uuid(), date: z.iso.date(),
  categoryId: id, notes: z.string().trim().max(3000),
  amount: z.number().min(0.01).max(1_000_000_000).multipleOf(0.01).optional(),
  paymentMethod: z.enum(['cash', 'bank', 'upi', 'card']).optional(),
  loss: z.object({ itemId: id, godownId: id.or(z.literal('')), quantity: z.number().positive().max(1_000_000) }).strict().optional(),
}).strict();

export const expenseRequest = z.discriminatedUnion('action', [
  recordExpenseRequest,
  z.object({
    ...fields, action: z.literal('remove'), expenseIds: z.array(id).min(1).max(500),
  }).strict(),
]);

export type ExpenseRequest = z.infer<typeof expenseRequest>;
export type RecordExpense = Omit<Extract<ExpenseRequest, { action: 'record' }>, 'action' | 'businessId' | 'requestId'>;

export function isInventoryLossCategory(name: string) {
  return name.trim().toLowerCase() === 'inventory loss';
}
