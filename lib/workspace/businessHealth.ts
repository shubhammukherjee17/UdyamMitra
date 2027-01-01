import type { Expense, Item, Transaction } from '@/types';
import type { CashMovement } from '@/lib/transactions/cashFlow';
import { cashInputs, projectCash, type Schedule } from '@/lib/reports/cashForecast';
import { accumulator, metrics, postExpense, postSale } from '@/lib/reports/performance';
import { addCalendarDays } from '@/lib/recurring/schedule';

export type HealthInput = {
  today: string; records: Transaction[]; expenses: Expense[]; movements: CashMovement[];
  items: Item[]; opening: number | null; schedules: Schedule[] | null;
};
const areas = {
  cash: ['Cash outlook', 30, '/reports?view=forecast', 'Check the cash forecast'],
  collections: ['Collections', 20, '/sales/collections', 'Review payment follow-ups'],
  profit: ['Profitability', 20, '/reports/performance', 'Check prices and recorded costs'],
  spending: ['Expense growth', 15, '/expenses', 'Review expense entries'],
  stock: ['Stock availability', 15, '/inventory', 'Inspect stock and reorder needs'],
} as const;
type Area = keyof typeof areas;
export type Level = 'urgent' | 'watch' | 'clear' | 'missing' | 'invalid';
const priority = { urgent: 0, invalid: 1, watch: 2, clear: 3, missing: 4 };
export const factors = { urgent: 0, watch: 0.5, clear: 1, missing: null, invalid: null };
function signal(area: Area, level: Level, message: string) {
  const [name, weight, href, action] = areas[area];
  return { area, name, weight, href, action, level, message };
}
type Signal = ReturnType<typeof signal>;
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const money = (n: number) => currency.format(n / 100);
const validDay = (date: string) => /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) &&
  new Date(date).toISOString().slice(0, 10) === date;

function stockRisk(items: Item[], today: string) {
  const soon = addCalendarDays(today, 14);
  let products = 0, empty = 0, low = 0, expired = 0, near = 0, invalid = 0;
  for (const item of items) {
    if (item.type !== 'product') continue;
    products++;
    const count = item.currentStock ?? item.openingStock;
    const floor = item.lowStockAlertLimit ?? 0;
    if (!Number.isFinite(count) || count < 0 || !Number.isFinite(floor) || floor < 0 ||
      (item.batchExpiry && !validDay(item.batchExpiry))) { invalid++; continue; }
    if (!count) empty++;
    else if (item.batchExpiry && item.batchExpiry < today) expired++;
    else {
      if (count <= floor) low++;
      if (item.batchExpiry && item.batchExpiry <= soon) near++;
    }
  }
  if (!products) return signal('stock', 'missing', 'No physical products tracked.');
  const summary = empty + ' out of stock · ' + low + ' low · ' + expired + ' expired · ' + near + ' expiring within 14 days.';
  if (invalid) return signal('stock', 'invalid', invalid + ' products need a stock or expiry correction. ' + summary);
  return signal('stock', expired || empty ? 'urgent' : low || near ? 'watch' : 'clear', summary);
}

function liquidity(input: HealthInput, signals: Signal[]) {
  const { today, records, movements, expenses, schedules, opening } = input;
  let data;
  try {
    data = cashInputs(today, records, movements, expenses, schedules ?? []);
  } catch {
    signals.push(signal('cash', 'invalid', 'Check dates, payment totals and recurring schedules.'),
      signal('collections', 'invalid', 'Balances could not be reconciled for this check.'));
    return;
  }
  const { outstanding, overdue, undated, lag } = data;
  const slow = lag !== null && lag >= 7;
  const delay = lag === null ? '' : ' Typical delay ' + lag + ' days across ' + data.samples + ' receipts.';
  signals.push(signal('collections', !outstanding && lag === null ? 'missing' :
    overdue > 0 && overdue / outstanding >= 0.25 ? 'urgent' : overdue || undated || slow ? 'watch' : 'clear',
    !outstanding && lag === null ? 'No open invoices and fewer than five linked receipts.' :
      money(overdue) + ' overdue of ' + money(outstanding) + ' open · ' + money(undated) + ' undated.' + delay));
  if (!schedules) {
    signals.push(signal('cash', 'invalid', 'Expense schedules unavailable. Refresh records.'));
    return;
  }
  if (opening === null) {
    signals.push(signal('cash', 'missing', 'Add a cash or bank account to estimate available funds.'));
    return;
  }
  try {
    const policy = { days: 30, opening, reserve: 0, percent: 100, delay: lag ?? 0, overhead: false };
    const forecast = projectCash(data, policy);
    const stress = projectCash(data, { ...policy, percent: 0 });
    const warning = forecast.gap ? 'First below zero on ' + forecast.first + '. Peak gap ' + money(forecast.gap) + '.' :
      stress.gap ? 'Without additional collections, the peak gap is ' + money(stress.gap) + '.' :
      'Lowest projected balance ' + money(forecast.low) + ' on ' + forecast.lowDate + '.';
    signals.push(signal('cash', forecast.gap ? 'urgent' : stress.gap || data.backlog ? 'watch' : 'clear',
      warning + (data.backlog ? ' Pending scheduled costs ' + money(data.backlog) + '.' : '')));
  } catch {
    signals.push(signal('cash', 'invalid', 'Check the recorded account balances.'));
  }
}

function performance({ today, records, expenses }: HealthInput, signals: Signal[]) {
  const start = addCalendarDays(today, -29), prior = addCalendarDays(today, -59);
  const book = accumulator();
  let validSales = true;
  try {
    for (const t of records) {
      if (t.type !== 'sale_invoice' && t.type !== 'sales_credit_note') continue;
      const date = t.date.slice(0, 10);
      if (date < prior || date > today) continue;
      postSale(book, t, date >= start ? 'current' : 'prior', 'totals');
    }
  } catch { validSales = false; }
  try {
    for (const e of expenses) {
      const date = e.date.slice(0, 10);
      if (date >= prior && date <= today) postExpense(book, e, date >= start ? 'current' : 'prior');
    }
    const current = metrics(book.current), previous = metrics(book.prior);
    const history = current.invoices + current.credits + current.spend > 0;
    const drop = previous.net > 0 && current.net <= previous.net * 0.8;
    const review = current.review + previous.review;
    const profit = !validSales || review ? signal('profit', 'invalid',
      'Review missing or zero costs and unreconciled sales before relying on profit.') :
      signal('profit', !history ? 'missing' : current.net < 0 ? 'urgent' : drop || !current.net ? 'watch' : 'clear',
        !history ? 'No recent sales or expenses.' : 'Net profit ' + money(current.net) + ' · prior ' + money(previous.net) + '.');
    let biggest = 0, category = '';
    for (const row of book.expenses.values()) {
      const change = row.current.operating - row.prior.operating;
      if (change > biggest && change >= row.prior.operating * 0.25 && change >= previous.operating * 0.05) {
        biggest = change;
        category = row.name;
      }
    }
    const delta = current.operating - previous.operating;
    const rising = previous.operating > 0 && delta >= previous.operating * 0.25;
    const spending = signal('spending', !previous.operating ? 'missing' : delta >= previous.operating * 0.5 ? 'urgent' :
      rising || biggest ? 'watch' : 'clear', 'Operating expenses ' + money(current.operating) + ' · prior ' + money(previous.operating) + '.' +
      (!previous.operating ? ' No prior baseline.' : biggest ? ' Largest unusual rise: ' + category + ' up ' + money(biggest) + '.' : ''));
    signals.push(profit, spending);
    return history;
  } catch {
    signals.push(signal('profit', 'invalid', 'Check sales and expenses.'), signal('spending', 'invalid', 'Check expense dates and amounts.'));
    return false;
  }
}

// A missing area has no score. An invalid record blocks the headline without
// suppressing warnings from independent areas.
export function businessHealth(input: HealthInput) {
  const signals: Signal[] = [];
  liquidity(input, signals);
  const activity = performance(input, signals);
  signals.push(stockRisk(input.items, input.today));
  signals.sort((a, b) => priority[a.level] - priority[b.level] || b.weight - a.weight);
  let earned = 0, weight = 0, coverage = 0;
  for (const s of signals) {
    const factor = factors[s.level];
    if (factor === null) continue;
    earned += s.weight * factor;
    weight += s.weight;
    coverage++;
  }
  const urgent = signals.some(s => s.level === 'urgent');
  const invalid = signals.some(s => s.level === 'invalid');
  const score = !activity || coverage < 3 || invalid ? null : Math.min(urgent ? 49 : 100, Math.round(100 * earned / weight));
  return { score, coverage, invalid, urgent, signals, alerts: signals.filter(s => priority[s.level] <= priority.watch) };
}
