import { z } from 'zod';
import type { Item, Transaction } from '@/types';
import { addCalendarDays, scheduleTimeZone } from '@/lib/recurring/schedule';
import { invoiceBalanceDue } from '@/lib/sales/payment';

export const reminderWorkspaceId = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
const preferences = z.strictObject({
  invoices: z.boolean(), stock: z.boolean(), leadDays: z.number().int().min(0).max(30), timeZone: scheduleTimeZone,
});
export type ReminderPreferences = z.infer<typeof preferences>;
export const reminderDefaults: ReminderPreferences = { invoices: false, stock: false, leadDays: 3, timeZone: 'Asia/Kolkata' };
export const reminderRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('save'), businessId: reminderWorkspaceId, preferences }),
  z.strictObject({ action: z.literal('run'), businessId: reminderWorkspaceId }),
]);
export type ReminderRequest = z.infer<typeof reminderRequest>;
export type ReminderKind = 'sales' | 'inventory';
export type ReminderAlert = { id: string; kind: ReminderKind; sourceId: string; title: string; detail: string; deliveredAt: number };
export type ReminderScan = { id: string; startedAt: number; finishedAt: number; delivered: number; status: 'completed' | 'failed'; message?: string };

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const invoiceDate = z.iso.date();

export function invoiceReminder(invoice: Transaction, today: string, leadDays: number) {
  const date = invoiceDate.safeParse(typeof invoice.dueDate === 'string' ? invoice.dueDate.slice(0, 10) : null);
  if (!date.success || invoice.type !== 'sale_invoice' || ['draft', 'cancelled', 'paid'].includes(invoice.status)) return null;
  const due = date.data;
  if (due > addCalendarDays(today, leadDays)) return null;
  const balance = invoiceBalanceDue(invoice);
  if (balance === null || balance <= 0) return null;
  const stage = due < today ? 'Overdue' : due === today ? 'Due today' : 'Due soon';
  return { due, stage, title: `${stage} · Invoice ${invoice.number || invoice.id}`, detail: `Due ${due} · ${inr.format(balance)} outstanding` };
}

export function stockReminder(item: Item) {
  const { currentStock, lowStockAlertLimit } = item;
  if (item.type !== 'product' || !Number.isFinite(currentStock) ||
    !Number.isFinite(lowStockAlertLimit) || lowStockAlertLimit < 0 || currentStock > lowStockAlertLimit) return null;
  return { title: `Low stock · ${item.name || item.id}`, detail: `${currentStock} ${item.unit || 'units'} on hand · Threshold ${lowStockAlertLimit}` };
}
