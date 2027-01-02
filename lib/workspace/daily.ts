import type { Expense, Item, Transaction } from '@/types';
import { invoiceBalanceDue } from '@/lib/sales/payment';
import { isPostedTransaction, moneyPaise, netSalesPaise, documentRevenue, recordedPaise, bookDay } from '@/lib/parties/ledger';
import type { CashMovement } from '@/lib/transactions/cashFlow';

export const categories = {
  sales: 'Net sales', receipts: 'Money received', expenses: 'Expenses', payments: 'Suppliers paid',
  customers: 'Open sales invoices', suppliers: 'Open purchase bills', overdue: 'Overdue invoices',
  today: 'Invoices due today', stock: 'Low stock',
};
export type Category = keyof typeof categories;
type Row = { title: string; detail: string; href: string; value: number | null };
type Group = { paise: number; count: number; rows: Row[]; incomplete: boolean };

export function transactionLink(row: Transaction) {
  const sale = ['sale_invoice', 'sales_credit_note', 'payment_in'].includes(row.type);
  const base = sale ? '/sales' : '/purchases';
  if (row.type === 'estimate') return '/sales/quotations/' + encodeURIComponent(row.id);
  if (row.type === 'purchase_order') return '/purchases/orders/' + encodeURIComponent(row.id);
  const id = row.linkedInvoiceId || row.returnOfId || (row.type.endsWith('_invoice') ? row.id : '');
  return id ? base + '/' + encodeURIComponent(id) : base;
}

// Count every contributing record. Materialize only the requested page, even for very large workspaces.
export function dailyReview(day: string, records: Transaction[], movements: CashMovement[], items: Item[],
  expenses: Expense[], selected?: Category, offset = 0) {
  const groups = Object.fromEntries(Object.keys(categories).map((key): [string, Group] =>
    [key, { paise: 0, count: 0, rows: [], incomplete: false }])) as Record<Category, Group>;
  function add(key: Category, paise: number) {
    const group = groups[key];
    group.paise += paise;
    if (!Number.isSafeInteger(group.paise)) group.incomplete = true;
    group.count++;
    return selected === key && group.count > offset && group.rows.length < 20;
  }
  let revenue: number | null = 0;
  const wanted = new Map<string, Row>();
  for (const m of movements) {
    if (m.day !== day) continue;
    const key = m.expense ? 'expenses' : m.direction === 'inflow' ? 'receipts' : 'payments';
    if (add(key, m.paise)) {
      const row = { title: m.recordId, detail: m.day, value: m.paise, href: '/expenses' };
      groups[key].rows.push(row);
      wanted.set(m.recordId, row);
    }
  }
  if (selected === 'expenses') {
    for (const e of expenses) {
      const row = wanted.get(e.id);
      if (row) { row.title = e.categoryName; row.detail = e.notes || e.paymentMethod; }
    }
  }
  function documentRow(tx: Transaction, value: number, detail: string) {
    return { title: tx.partyName || 'Walk-in', href: transactionLink(tx), detail: tx.number + ' · ' + detail, value };
  }
  for (const tx of records) {
    if (selected === 'receipts' || selected === 'payments') {
      const row = wanted.get(tx.id);
      if (row) Object.assign(row, documentRow(tx, row.value!, day));
    }
    if (!isPostedTransaction(tx)) continue;
    const sale = tx.type === 'sale_invoice';
    if ((sale || tx.type === 'sales_credit_note') && tx.date?.slice(0, 10) === day) {
      const value = netSalesPaise(tx);
      const base = documentRevenue(tx);
      if (revenue !== null) {
        const next: number = revenue + (sale ? 1 : -1) * (base ?? NaN);
        revenue = Number.isSafeInteger(next) ? next : null;
      }
      if (recordedPaise(tx.grandTotal) === null) groups.sales.incomplete = true;
      else if (add('sales', value)) groups.sales.rows.push(documentRow(tx, value, sale ? 'Invoice' : 'Credit note'));
    }
    if ((!sale && tx.type !== 'purchase_invoice') || tx.status === 'paid') continue;
    const key = sale ? 'customers' : 'suppliers';
    const dated = bookDay(tx.dueDate);
    const stage = sale && dated && dated <= day ? dated === day ? 'today' : 'overdue' : null;
    const balance = invoiceBalanceDue(tx);
    if (balance === null) {
      groups[key].incomplete = true;
      if (stage) groups[stage].incomplete = true;
      continue;
    }
    if (balance <= 0) continue;
    const amount = moneyPaise(balance);
    const label = dated ? 'Due ' + dated : 'No due date';
    if (add(key, amount)) groups[key].rows.push(documentRow(tx, amount, label));
    if (stage && add(stage, amount)) groups[stage].rows.push(documentRow(tx, amount, label));
  }
  for (const item of items) {
    if (item.type !== 'product' || !Number.isFinite(item.currentStock) ||
      !Number.isFinite(item.lowStockAlertLimit) || item.lowStockAlertLimit < 0 || item.currentStock > item.lowStockAlertLimit) continue;
    if (add('stock', 0)) groups.stock.rows.push({ title: item.name, value: null,
      detail: item.currentStock + ' ' + item.unit + ' left · Minimum ' + item.lowStockAlertLimit,
      href: '/inventory/' + encodeURIComponent(item.id) });
  }
  return Object.assign(groups, { revenue });
}

export function compareClose(opening: string, closing: string, net: number) {
  const amount = (value: string) => /^-?\d{1,12}(\.\d{1,2})?$/.test(value.trim()) ? moneyPaise(Number(value)) : null;
  const start = amount(opening), end = amount(closing);
  if (start === null || end === null || !Number.isSafeInteger(net)) return null;
  const expected = start + net;
  const difference = end - expected;
  return Number.isSafeInteger(expected) && Number.isSafeInteger(difference) ? { expected, difference } : null;
}
