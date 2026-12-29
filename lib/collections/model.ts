import { z } from 'zod';
import type { Transaction } from '@/types';
import { invoiceBalanceDue } from '@/lib/sales/payment';

export const outcomes = { promised: 'Payment promised', contacted: 'Contacted', unanswered: 'No answer', snoozed: 'Remind me later' };
export const filters = { all: 'All open', ready: 'Due for contact', later: 'Upcoming', undated: 'No date', promises: 'Promises' };
const id = z.string().max(128).regex(/^[a-zA-Z0-9_-]+$/);
const target = { businessId: id, invoiceId: id, version: z.number().int().nonnegative(), paise: z.number().int().positive() };
export const query = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list'), businessId: id, filter: z.enum(filtersKeys()),
    after: z.strictObject({ key: z.string().max(64), id }).optional() }),
  z.strictObject({ action: z.literal('review'), ...target }),
  z.strictObject({ action: z.literal('log'), ...target, outcome: z.enum(['promised','contacted','unanswered','snoozed']), next: z.iso.date() }),
]);
function filtersKeys() { return Object.keys(filters) as (keyof typeof filters)[]; }
export type RequestData = z.infer<typeof query>;
export type Entry = { outcome: keyof typeof outcomes; next: string; at: number; version: number };
export type Bill = { id: string; customer: string; number: string; dueDay: string; paise: number; follow: Entry | null };
export type Page = { rows: Bill[]; today: string; after?: { key: string; id: string } };
export type Review = { bill: Bill; history: Entry[]; today: string; message: string };

const iso = z.iso.date();
export function priority(row: Transaction, follow: Entry | null = null) {
  const dueDay = row.dueDate ? iso.safeParse(row.dueDate.slice?.(0, 10)).data ?? '' : '';
  const amount = row.type === 'sale_invoice' && !['draft','cancelled','paid'].includes(row.status) ? invoiceBalanceDue(row) : null;
  const paise = Math.round((amount ?? 0) * 100);
  const date = follow?.next || dueDay || 'undated';
  const promised = follow?.outcome === 'promised';
  // One ordered field per view. Earlier dates win, then promises and larger balances.
  const collect = paise > 0 ? [date, promised ? 0 : 1, String(Number.MAX_SAFE_INTEGER - paise).padStart(16, '0')].join(':') : '';
  return { collect, promiseKey: promised ? collect : '', dueDay, follow };
}

export function reason(bill: Bill, today: string) {
  const date = bill.follow?.next || bill.dueDay;
  if (!date) return 'Confirm a due date';
  const days = (Date.parse(today) - Date.parse(date)) / 86400000;
  const promise = bill.follow?.outcome === 'promised';
  if (days < 0) return (promise ? 'Promised for ' : bill.follow ? 'Contact on ' : 'Due ') + date;
  if (!days) return promise ? 'Payment promised today' : bill.follow ? 'Follow up today' : 'Due today';
  return (promise ? 'Promise overdue' : bill.follow ? 'Follow-up overdue' : 'Overdue') + ' by ' + days + (days === 1 ? ' day' : ' days');
}

export function draft(bill: Bill, today: string, business: string) {
  const amount = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(bill.paise / 100);
  const due = bill.dueDay ? ' (due ' + bill.dueDay + ')' : '';
  const promise = bill.follow?.outcome === 'promised' && bill.follow.next <= today ? bill.follow.next : '';
  const ask = promise ? 'We expected payment on ' + promise + '. Could you confirm its status?'
    : bill.dueDay && bill.dueDay < today ? 'Could you let us know when to expect payment?' : 'Please confirm the expected payment date.';
  return 'Hello, ' + (business ? 'this is a reminder from ' + business + '. ' : '') + 'Our records show ' + amount + ' outstanding on invoice ' + bill.number + due +
    '. ' + ask + ' If you have already paid, please share the payment reference. Thank you.';
}
