import type { Item, Transaction } from '@/types';
import { stockUnits, stockScale } from '@/lib/inventory/stock';
import { stockIssue } from '@/lib/inventory/search';
import { addCalendarDays } from '@/lib/recurring/schedule';
import { isPostedTransaction } from '@/lib/parties/ledger';

export type Movement = { sold: number; credits: number; days: number; last: string; daily?: Record<number, number> };
export type MovementPage = {
  today: string;
  entries: [string, Movement][];
  count: number;
  next?: { date: string; id: string; snapshot: number };
};

function sum(a: number, b: number) {
  const value = a + b;
  if (!Number.isSafeInteger(value)) throw new Error('Stock analysis exceeds the supported range.');
  return value;
}

export function accumulate(target: Map<string, Movement>, id: string, delta: Movement) {
  const row = target.get(id);
  if (!row) {
    target.set(id, delta.daily ? { ...delta, daily: { ...delta.daily } } : { ...delta });
    return;
  }
  if (delta.daily) {
    const daily = row.daily ??= {};
    for (const key in delta.daily) daily[key] = sum(daily[key] ?? 0, delta.daily[key]);
  }
  row.sold = sum(row.sold, delta.sold);
  row.credits = sum(row.credits, delta.credits);
  row.days |= delta.days;
  if (delta.last > row.last) row.last = delta.last;
}

// Each bit represents one selling day, so repeated lines, documents and page
// boundaries cannot inflate frequency. Forecasting uses ten full weeks before today.
export function movementPage(records: Iterable<Transaction>, today: string) {
  const end = Date.parse(today);
  const result = new Map<string, Movement>();
  for (const record of records) {
    if (!isPostedTransaction(record) || !['sale_invoice', 'sales_credit_note'].includes(record.type)) continue;
    const day = record.date.slice(0, 10);
    const age = (end - Date.parse(day)) / 86400000;
    const sale = record.type === 'sale_invoice';
    if (age < 0 || age >= 180 || (!sale && age > 70)) continue;
    if (!Number.isInteger(age) || new Date(day).toISOString().slice(0, 10) !== day) throw new Error('Invalid invoice date');
    for (const line of record.items) {
      if (!line.itemId) continue; // Free-text lines have no catalog association.
      const units = stockUnits(line.quantity);
      if (units <= 0) throw new Error('Invalid invoice quantity');
      accumulate(result, line.itemId, {
        sold: sale && age < 30 ? units : 0,
        credits: !sale && age < 30 ? units : 0,
        days: sale && age < 30 ? 1 << age : 0,
        last: sale ? day : '',
      });
      if (age >= 1 && age <= 70) {
        const daily = result.get(line.itemId)!.daily ??= {};
        daily[age] = sum(daily[age] ?? 0, sale ? units : -units);
      }
    }
  }
  return result;
}

export const filters = {
  all: 'All products', urgent: 'Out or ≤7 days left', fast: 'Fast moving', slow: 'Slow moving',
  regular: 'Regular', excess: 'Overstock', dormant: 'Dead stock candidates',
  unseen: 'No sales recorded', quiet: 'No recent activity', check: 'Review counts',
};
type Group = keyof typeof filters;
export type Insight = {
  item: Item; group: Group; issue: string; onHand: number; days: number | null;
  last: string; sold: number; credits: number; cost: number | null;
};

export function matches(row: Insight, group: Group) {
  if (group === 'urgent') return row.days !== null && row.days <= 7;
  if (group === 'excess') return row.days !== null && row.days > 90;
  return group === 'all' || row.group === group;
}

export function valueAtCost(units: number, price: number) {
  const paise = Math.round(price * 100);
  if (!Number.isSafeInteger(paise) || paise <= 0) return null;
  const value = Number((BigInt(units) * BigInt(paise) + BigInt(500000)) / BigInt(stockScale));
  return Number.isSafeInteger(value) ? value : null;
}

export function stockReport(items: Item[], godowns: ReadonlyMap<string, string>, movements: Map<string, Movement>, today: string) {
  const cutoff = addCalendarDays(today, -90);
  const rows: Insight[] = [];
  let blocked = 0, missing = 0, urgent = 0, excess = 0, dormant = 0, invalid = 0;
  for (const item of items) {
    if (item.type !== 'product') continue;
    const issue = stockIssue(item, godowns);
    const onHand = item.currentStock ?? item.openingStock ?? 0;
    const units = issue ? 0 : stockUnits(onHand);
    const { sold, credits, days: mask, last } = movements.get(item.id) ?? { sold: 0, credits: 0, days: 0, last: '' };
    const net = sold - credits;
    let frequency = 0;
    for (let bits = mask; bits; bits &= bits - 1) frequency++;
    const group = issue ? 'check' : !last ? 'unseen' : last <= cutoff && units > 0 ? 'dormant'
      : !frequency ? 'quiet' : frequency >= 10 ? 'fast' : frequency <= 2 ? 'slow' : 'regular';
    const days = issue ? null : !units ? 0 : net > 0 ? Math.ceil(units * 30 / net) : null;
    const cost = issue ? null : valueAtCost(units, item.purchasePrice);
    if (group === 'dormant') {
      dormant++;
      if (cost === null) missing++;
      else blocked = sum(blocked, cost);
    }
    if (issue) invalid++;
    if (days !== null && days <= 7) urgent++;
    if (days !== null && days > 90) excess++;
    rows.push({ item, issue, onHand, days, last, group, sold: sold / stockScale, credits: credits / stockScale, cost });
  }
  rows.sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity));
  return { rows, blocked, missing, urgent, excess, dormant, invalid };
}
