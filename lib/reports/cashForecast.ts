import type { Expense, Transaction } from '@/types';
import { moneyPaise, isPostedTransaction } from '@/lib/parties/ledger';
import { recordedInvoiceAmounts } from '@/lib/sales/payment';
import type { CashMovement } from '@/lib/transactions/cashFlow';
import { addCalendarDays, calendarDaysBetween, followingDate, type RecurringSchedule } from '@/lib/recurring/schedule';

export type Schedule = RecurringSchedule & { template: { amount: number } };
export type Scenario = { days: number; opening: number; reserve: number; percent: number; delay: number; overhead: boolean };
const limit = 90;
function safe(n: number) {
  if (!Number.isSafeInteger(n)) throw Error('Check monetary values');
  return n;
}
export function paise(n: number) {
  if (!Number.isFinite(n)) throw Error('Invalid balance');
  safe(Math.round(Math.abs(n) * 100 * (1 + Number.EPSILON)));
  return moneyPaise(n);
}
function dateOnly(raw: string) {
  const day = raw.slice(0, 10);
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || new Date(day).toISOString().slice(0, 10) !== day)
    throw Error('Invalid date');
  return day;
}
function ratio(n: number, numerator: number, denominator: number) {
  return safe(Number((BigInt(n) * BigInt(numerator) + BigInt(Math.floor(denominator / 2))) / BigInt(denominator)));
}

// Reduce the report's existing ledger once. Scenario edits only visit daily buckets.
export function cashInputs(today: string, transactions: Iterable<Transaction>, movements: Iterable<CashMovement>,
  expenses: Expense[], schedules: Schedule[]) {
  const days = Array.from({ length: limit }, (_, i) => ({
    date: addCalendarDays(today, i), sales: 0, bills: 0, incoming: 0, outgoing: 0, recurring: 0,
  }));
  const byDate = new Map(days.map(d => [d.date, d]));
  const start = addCalendarDays(today, -56), middle = addCalendarDays(today, -28);
  const history = [{ incoming: 0, outgoing: 0 }, { incoming: 0, outgoing: 0 }];
  let outstanding = 0, overdue = 0, undated = 0, immediate = 0, backlog = 0, overhead = 0;
  const recentDays = new Set<string>();
  const sources = new Set(schedules.filter(s => s.status === 'active').map(s => s.sourceId));
  const active = new Map(schedules.filter(s => s.status === 'active').map(s => [s.id, s.nextDate]));
  const posted = new Set<string>();
  for (const expense of expenses) {
    if (expense.recurringScheduleId) {
      const next = active.get(expense.recurringScheduleId);
      if (next && expense.recurringPeriod && expense.recurringPeriod >= next && expense.recurringPeriod <= days[limit - 1].date)
        posted.add(expense.recurringScheduleId + '/' + expense.recurringPeriod);
      if (expense.date >= start && expense.date.slice(0, 10) < today) sources.add(expense.id);
    }
  }
  const delays = Array<number>(limit + 1).fill(0);
  const training = Array<number>(limit + 1).fill(0);
  let samples = 0, trained = 0;
  for (const m of movements) {
    if (!m.day) throw Error('Invalid cash date');
    if (m.day > today) {
      const bucket = byDate.get(m.day);
      if (bucket) {
        const field = m.direction === 'inflow' ? 'incoming' : 'outgoing';
        bucket[field] = safe(bucket[field] + m.paise);
      }
    } else if (m.day >= start && m.day < today) {
      if (m.collectionDue && m.direction === 'inflow' && m.paise > 0) {
        const lag = calendarDaysBetween(dateOnly(m.collectionDue), m.day);
        const daysLate = Math.min(limit, Math.max(0, lag));
        delays[daysLate]++;
        if (m.day < middle) { training[daysLate]++; trained++; }
        samples++;
      }
      const previous = history[m.day < middle ? 0 : 1];
      const field = m.direction === 'inflow' ? 'incoming' : 'outgoing';
      previous[field] = safe(previous[field] + m.paise);
      if (m.expense && !sources.has(m.recordId)) {
        overhead = safe(overhead + m.paise);
        recentDays.add(m.day);
      }
    }
  }
  for (const t of transactions) {
    if ((t.type !== 'sale_invoice' && t.type !== 'purchase_invoice') || !isPostedTransaction(t)) continue;
    const { remaining } = recordedInvoiceAmounts(t);
    if (!remaining) continue;
    const date = t.dueDate ? dateOnly(t.dueDate) : '';
    const issued = dateOnly(t.date);
    if (date && date < issued) throw Error('Invalid invoice dates');
    if (t.type === 'sale_invoice') {
      outstanding = safe(outstanding + remaining);
      if (!date) undated = safe(undated + remaining);
      else if (date < today) overdue = safe(overdue + remaining);
      else {
        const day = byDate.get(date);
        if (day) day.sales = safe(day.sales + remaining);
      }
    } else {
      const due = date || issued;
      if (due <= today && (!date || due < today)) immediate = safe(immediate + remaining);
      const day = due <= today ? days[0] : byDate.get(due);
      if (day) day.bills = safe(day.bills + remaining);
    }
  }
  for (const s of schedules) {
    if (s.status !== 'active' || s.kind !== 'expenses') continue;
    const amount = paise(s.template.amount);
    if (amount <= 0 || !['weekly', 'monthly'].includes(s.frequency)) throw Error('Invalid schedule');
    const anchor = dateOnly(s.startDate);
    let date = dateOnly(s.nextDate);
    for (let i = 0; date <= days[limit - 1].date; i++) {
      if (i > 600 || date < anchor) throw Error('Review schedule backlog');
      if (!posted.has(s.id + '/' + date)) {
        const day = date < today ? days[0] : byDate.get(date)!;
        day.recurring = safe(day.recurring + amount);
        if (date < today) backlog = safe(backlog + amount);
      }
      date = followingDate(date, anchor, s.frequency);
    }
  }
  // Use the upper median for an even sample. Cap the suggested delay at the forecast horizon.
  function median(histogram: number[], size: number) {
    let count = 0;
    return size < 5 ? null : histogram.findIndex(n => (count += n) > size / 2);
  }
  const lag = median(delays, samples);
  // Test the older 28-day median against the following 28 days without future leakage.
  const expected = median(training, trained), tested = samples - trained;
  const validation = expected === null || tested < 5 ? null : {
    expected, tested, trained,
    meanError: delays.reduce((sum, n, i) => sum + Math.abs(i - expected) * (n - training[i]), 0) / tested,
  };
  return { days, history, samples, lag, validation, outstanding, overdue, undated, immediate, backlog, overhead, sample: recentDays.size };
}

export function projectCash(input: ReturnType<typeof cashInputs>, s: Scenario) {
  const { days, reserve, opening, delay, percent } = s;
  if (![7, 30, 90].includes(days) || safe(delay) < 0 || delay > 90 || safe(percent) < 0 ||
    percent > 100 || safe(reserve) < 0) throw Error('Invalid scenario');
  let balance = safe(opening), low = opening, lowDate = input.days[0].date;
  let first = opening < reserve ? lowDate : '';
  let sales = 0, bills = 0, recurring = 0, expenses = 0, incoming = 0, outgoing = 0, eligible = 0;
  const daily = input.days.slice(0, days).map((day, i) => {
    if (i >= delay) eligible = safe(eligible + input.days[i - delay].sales);
    const collected = ratio(eligible, percent, 100);
    const estimate = s.overhead ? ratio(input.overhead, i + 1, 56) : 0;
    const received = safe(collected - sales + day.incoming);
    const paid = safe(day.bills + day.recurring + day.outgoing + (estimate - expenses));
    sales = collected;
    expenses = estimate;
    bills = safe(bills + day.bills);
    recurring = safe(recurring + day.recurring);
    incoming = safe(incoming + received);
    outgoing = safe(outgoing + paid);
    balance = safe(balance + (received - paid));
    if (balance < low) { low = balance; lowDate = day.date; }
    if (!first && balance < reserve) first = day.date;
    return { date: day.date, received, paid, balance };
  });
  return { daily, sales, bills, recurring, expenses, incoming, outgoing, balance, low, lowDate, first,
    gap: Math.max(0, safe(reserve - low)), net: safe(incoming - outgoing) };
}
