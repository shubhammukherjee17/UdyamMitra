import { isPostedTransaction, recordedPaise, inventoryLoss, documentRevenue, inconsistentTax } from '@/lib/parties/ledger';
import type { Expense, Transaction } from '@/types';

function safe(n: number) {
  if (!Number.isSafeInteger(n)) throw Error('Amount out of range');
  return n;
}
function money(value: number) {
  const amount = recordedPaise(value);
  if (amount === null) throw Error('Check recorded amounts');
  return amount;
}

function figures() {
  return { revenue: 0, cost: 0, operating: 0, loss: 0, credits: 0, invoices: 0, review: 0 };
}
type Figures = ReturnType<typeof figures>;
type Row = { id: string; name: string; current: Figures; prior: Figures };
export const groups = ['products', 'customers', 'expenses'] as const;
export type Group = typeof groups[number];
export function accumulator() {
  return { current: figures(), prior: figures(), products: new Map<string, Row>(),
    customers: new Map<string, Row>(), expenses: new Map<string, Row>() };
}
export type Book = ReturnType<typeof accumulator>;
type Period = 'current' | 'prior';

function bucket(rows: Map<string, Row>, id: string, name: string, period: Period) {
  let row = rows.get(id);
  if (!row) {
    row = { id, name: (name || 'Unnamed').slice(0, 120), current: figures(), prior: figures() };
    rows.set(id, row);
  }
  return row[period];
}
function add(to: Figures, from: Figures) {
  to.revenue = safe(to.revenue + from.revenue);
  to.cost = safe(to.cost + from.cost);
  to.operating = safe(to.operating + from.operating);
  to.loss = safe(to.loss + from.loss);
  to.credits = safe(to.credits + from.credits);
  to.invoices += from.invoices;
  to.review += from.review;
}

// Revenue is after discounts, excluding tax. Payments never change profit.
export function postSale(book: Book, t: Transaction, period: Period, detail: 'full' | 'totals' = 'full') {
  if ((t.type !== 'sale_invoice' && t.type !== 'sales_credit_note') || !isPostedTransaction(t)) return;
  const credit = t.type === 'sales_credit_note';
  const sign = credit ? -1 : 1;
  const invoice = figures();
  invoice.invoices = credit ? 0 : 1;
  const recorded = documentRevenue(t);
  if (recorded === null) throw Error('Check invoice subtotal, discount and net amounts');
  const conflict = inconsistentTax(t, recorded);
  const lines = t.items ?? [];
  const matched = lines.length > 0 && lines.every(line => Number.isFinite(line.netAmount)) &&
    (lines.reduce((n, line) => safe(n + money(line.netAmount)), 0) === recorded);
  for (const line of lines) {
    const value = figures();
    if (matched) value.revenue = sign * money(line.netAmount);
    const cost = credit && line.returnedCost != null ? line.returnedCost :
      line.purchasePrice == null ? undefined : line.quantity * line.purchasePrice;
    if (cost !== undefined) value.cost = sign * money(cost);
    if (!cost || !matched || conflict) value.review++;
    if (credit) value.credits = -value.revenue;
    add(invoice, value);
    if (detail === 'full' && matched) add(bucket(book.products, line.itemId ? 'item:' + line.itemId : 'unknown',
      line.itemId ? line.name : 'Unlinked items', period), value);
  }
  // Never invent a per-item split for old invoices without reconciling lines.
  if (!matched) {
    invoice.revenue = sign * recorded;
    invoice.credits = credit ? recorded : 0;
    invoice.review = Math.max(1, invoice.review);
    if (detail === 'full') add(bucket(book.products, 'unallocated', 'Unallocated invoices', period), invoice);
  }
  add(book[period], invoice);
  if (detail === 'totals') return;
  const known = t.partyId && t.partyId !== 'walk-in';
  add(bucket(book.customers, known ? 'party:' + t.partyId : 'unknown',
    known ? t.partyName : 'Walk-in / unlinked', period), invoice);
}

export function postExpense(book: Book, row: Expense, period: Period, detail: 'full' | 'totals' = 'full') {
  const value = figures();
  const loss = inventoryLoss(row);
  if (detail === 'totals') {
    const key = loss ? 'loss' : 'operating';
    book[period][key] = safe(book[period][key] + money(row.amount));
    return;
  }
  if (loss) {
    value.loss = money(row.amount);
    add(bucket(book.products, row.lostItemId ? 'item:' + row.lostItemId : 'unknown',
      row.lostItemId ? row.lostItemName || 'Inventory loss' : 'Unlinked items', period), value);
  } else value.operating = money(row.amount);
  add(book[period], value);
  add(bucket(book.expenses, loss ? 'loss' : 'category:' + (row.categoryId || row.categoryName),
    loss ? 'Inventory losses' : row.categoryName, period), value);
}

// Keep named totals. Rankings only need five measures per period, so avoid
// repeating fourteen field names for every distinct customer and item.
function compact(f: Figures) {
  return [f.revenue, f.cost, f.loss, f.operating, f.review] as const;
}
function unpack(row: Figures, [revenue, cost, loss, operating, review]: ReturnType<typeof compact>) {
  row.revenue = safe(row.revenue + revenue);
  row.cost = safe(row.cost + cost);
  row.loss = safe(row.loss + loss);
  row.operating = safe(row.operating + operating);
  row.review += review;
}
export function pack(book: Book) {
  const list = (group: Group) => Array.from(book[group].values(), row =>
    [row.id, row.name, compact(row.current), compact(row.prior)] as const);
  return { current: book.current, prior: book.prior, products: list('products'),
    customers: list('customers'), expenses: list('expenses') };
}
export type PerformancePage = ReturnType<typeof pack> & {
  start: string; priorStart: string; end: string; count: number;
  next?: { snapshot: number; end: string; expenses: boolean; cursor?: { date: string; id: string } };
};

export function merge(book: Book, page: ReturnType<typeof pack>) {
  add(book.current, page.current);
  add(book.prior, page.prior);
  for (const group of groups) for (const [id, name, current, prior] of page[group]) {
    unpack(bucket(book[group], id, name, 'current'), current);
    unpack(bucket(book[group], id, name, 'prior'), prior);
  }
}

export function metrics(f: Figures) {
  const gross = safe(f.revenue - f.cost);
  const spend = safe(f.operating + f.loss);
  const net = safe(gross - spend);
  return { ...f, gross, spend, net, margin: f.revenue > 0 ? 100 * net / f.revenue : null };
}
export function analyze(book: Book) {
  const current = metrics(book.current), prior = metrics(book.prior);
  const rank = (group: Group) => Array.from(book[group].values(), row => {
    const now = metrics(row.current), before = metrics(row.prior);
    const value = group === 'expenses' ? now.spend : now.net;
    const previous = group === 'expenses' ? before.spend : before.net;
    return { id: row.id, name: row.name, revenue: now.revenue, margin: now.margin, value,
      delta: safe(value - previous), previous, review: now.review, priorReview: before.review };
  }).sort((a, b) => Number(!!a.review) - Number(!!b.review) || b.value - a.value || a.id.localeCompare(b.id));
  const products = rank('products'), customers = rank('customers'), expenses = rank('expenses');
  const loss = products.reduce<typeof products[number] | undefined>((worst, r) =>
    !r.review && r.value < (worst?.value ?? 0) ? r : worst, undefined);
  const rise = expenses.reduce<typeof expenses[number] | undefined>((max, r) =>
    r.delta > (max?.delta ?? 0) ? r : max, undefined);
  const best = customers.find(r => r.id !== 'unknown' && !r.review && r.value > 0);
  return { current, prior, products, customers, expenses, loss, rise, best,
    change: safe(current.net - prior.net), salesChange: safe(current.revenue - prior.revenue),
    costChange: safe(current.cost - prior.cost), spendChange: safe(current.spend - prior.spend) };
}
