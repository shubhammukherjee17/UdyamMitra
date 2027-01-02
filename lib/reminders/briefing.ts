import type { Expense, Item, Transaction } from '@/types';
import { moneyPaise, isPostedTransaction } from '@/lib/parties/ledger';
import { invoiceBalanceDue } from '@/lib/sales/payment';
import { addCalendarDays, scheduleDay } from '@/lib/recurring/schedule';

export const briefingZone = 'Asia/Kolkata';
export const briefingDay = (instant: number) => scheduleDay(instant, briefingZone);
export function emptyBrief(day: string) {
  return { day, yesterday: addCalendarDays(day, -1), sales: 0, priorSales: 0, saleCount: 0,
    expenses: 0, priorExpenses: 0, losses: 0, overdue: 0, due: 0, upcoming: 0,
    bills: 0, expiring: 0, review: 0 };
}
export type Totals = ReturnType<typeof emptyBrief>;
export type Edition = Totals & { generatedAt: number; read: boolean };
export type Inbox = { enabled: boolean; editions: Edition[]; pending?: boolean; failed?: boolean };
function sum(a: number, b: number) {
  const total = a + b;
  if (!Number.isSafeInteger(total)) throw Error('Amount out of range');
  return total;
}
function valid(n: number) {
  return Number.isFinite(n) && n >= 0 && Number.isSafeInteger(Math.round(n * 100));
}

// Inputs are projected and date-filtered at the database. No names or notes are retained.
export function salesActivity(t: Totals, row: Transaction) {
  if (!isPostedTransaction(row) || !['sale_invoice', 'sales_credit_note'].includes(row.type)) return;
  const discount = row.discountTotal ?? 0;
  if (!valid(row.subTotal) || !valid(discount) || discount > row.subTotal) { t.review++; return; }
  const credit = row.type === 'sales_credit_note';
  const net = (moneyPaise(row.subTotal) - moneyPaise(discount)) * (credit ? -1 : 1);
  if (row.date.slice(0, 10) === t.yesterday) {
    t.sales = sum(t.sales, net);
    if (!credit) t.saleCount++;
  } else t.priorSales = sum(t.priorSales, net);
}
export function expenseActivity(t: Totals, row: Expense) {
  if (!valid(row.amount)) { t.review++; return; }
  const recent = row.date.slice(0, 10) === t.yesterday;
  if (row.isInventoryLoss || row.paymentMethod === 'inventory_loss') {
    if (recent) t.losses = sum(t.losses, moneyPaise(row.amount));
    return;
  }
  const key = recent ? 'expenses' : 'priorExpenses';
  t[key] = sum(t[key], moneyPaise(row.amount));
}
export function obligations(t: Totals, row: Transaction) {
  if (!isPostedTransaction(row) || !['sale_invoice', 'purchase_invoice'].includes(row.type)) return;
  const balance = invoiceBalanceDue(row);
  const due = row.dueDate?.slice(0, 10);
  if (balance === null || !due || !Number.isFinite(Date.parse(due)) || new Date(due).toISOString().slice(0, 10) !== due) {
    t.review++;
    return;
  }
  const key = row.type === 'purchase_invoice' ? 'bills' : due < t.day ? 'overdue' : due === t.day ? 'due' : 'upcoming';
  t[key] = sum(t[key], moneyPaise(balance));
}
export function expiryActivity(t: Totals, item: Item) {
  if (item.type !== 'product') return;
  const stock = item.currentStock ?? item.openingStock;
  if (!Number.isFinite(stock) || stock < 0) { t.review++; return; }
  if (stock > 0) t.expiring++;
}

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
export const rupees = (n: number) => currency.format(n / 100);
export function priorities(t: Totals) {
  const alerts: { title: string; href: string; urgent: boolean }[] = [];
  const push = (title: string, href: string, urgent = false) => alerts.push({ title, href, urgent });
  if (t.review) push('Check ' + t.review + ' incomplete entries before using these figures', '/reports', true);
  if (t.overdue) push('Follow up on ' + rupees(t.overdue) + ' overdue from the last 30 days', '/sales/collections', true);
  if (t.bills) push('Plan for ' + rupees(t.bills) + ' in outstanding dated supplier bills', '/purchases', true);
  if (t.expiring) push('Inspect ' + t.expiring + ' stocked product' + (t.expiring === 1 ? '' : 's') + ' expiring within seven days', '/inventory', true);
  if (t.due) push('Confirm ' + rupees(t.due) + ' in collections due today', '/sales/collections');
  if (t.losses) push('Review ' + rupees(t.losses) + ' in stock losses yesterday', '/inventory');
  if (!t.review && t.priorExpenses > 0 && t.expenses >= 1.5 * t.priorExpenses / 7)
    push('Check expenses at least 50% above the previous seven-day average', '/expenses');
  if (!t.review && t.priorSales > 0 && t.sales <= 0.75 * t.priorSales / 7)
    push('Review sales at least 25% below the previous seven-day average', '/reports/performance');
  return alerts;
}
