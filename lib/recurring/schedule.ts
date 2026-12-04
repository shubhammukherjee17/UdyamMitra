import { z } from 'zod';
import type { RecordExpense } from '@/lib/expenses/request';
import type { SaleRequest } from '@/lib/sales/invoice';

const day = 86_400_000;
const id = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
const scope = { businessId: id, kind: z.enum(['sales', 'expenses']), scheduleId: z.uuid() };
export const scheduleTimeZone = z.string().trim().min(1).max(100).refine(value => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return !/^[+-]/.test(value);
  } catch {
    return false;
  }
}, 'Use a valid time zone such as Asia/Kolkata.');

export const recurringRequest = z.discriminatedUnion('action', [
  z.strictObject({ ...scope, action: z.literal('create'), sourceId: id, label: z.string().trim().min(1).max(100),
    startDate: z.iso.date(), timeZone: scheduleTimeZone, frequency: z.enum(['weekly', 'monthly']) }),
  z.strictObject({ ...scope, action: z.literal('cancel') }),
  z.strictObject({ ...scope, action: z.literal('run') }),
]);
export type RecurringRequest = z.infer<typeof recurringRequest>;
export type RecurringKind = RecurringRequest['kind'];
export type RecurringFrequency = Extract<RecurringRequest, { action: 'create' }>['frequency'];
export type RecurringSchedule = {
  id: string;
  kind: RecurringKind;
  label: string;
  sourceId: string;
  timeZone: string;
  frequency: RecurringFrequency;
  startDate: string;
  nextDate: string;
  nextRunAt?: number;
  status: 'active' | 'cancelled';
  lastRun?: { date: string; recordId: string; number?: string };
  lastError?: string;
};

export type InvoiceTemplate = Pick<SaleRequest, 'partyId' | 'customerName' | 'customerPhone' | 'customerAddress' | 'items'> & { dueDays?: number };
export type ExpenseTemplate = Pick<RecordExpense, 'categoryId' | 'notes'> & Required<Pick<RecordExpense, 'amount' | 'paymentMethod'>>;

export function scheduleDay(instant: number, timeZone: string) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(instant));
}

export function scheduleDueAt(date: string, timeZone: string) {
  const utc = Date.parse(date);
  const formatter = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  let low = utc - 2 * day;
  let high = utc + 2 * day;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (formatter.format(new Date(mid)) >= date) high = mid;
    else low = mid;
  }
  return high;
}

export function addCalendarDays(date: string, days: number) {
  return new Date(Date.parse(date) + days * day).toISOString().slice(0, 10);
}

export function calendarDaysBetween(date: string, end: string) {
  return (Date.parse(end) - Date.parse(date)) / day;
}

export function followingDate(current: string, anchor: string, frequency: RecurringFrequency) {
  if (frequency === 'weekly') return addCalendarDays(current, 7);
  const first = new Date(current.slice(0, 7) + '-01');
  first.setUTCMonth(first.getUTCMonth() + 1);
  const monthEnd = new Date(first);
  monthEnd.setUTCMonth(first.getUTCMonth() + 1, 0);
  first.setUTCDate(Math.min(Number(anchor.slice(8)), monthEnd.getUTCDate()));
  return first.toISOString().slice(0, 10);
}
