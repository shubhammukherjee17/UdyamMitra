import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const aliases = registerHooks({
  resolve(name, context, nextResolve) {
    return nextResolve(name.startsWith('@/') ? new URL(`../${name.slice(2)}.ts`, import.meta.url).href : name, context);
  },
});
const { dailyReview, compareClose } = await import('../lib/workspace/daily.ts');
const { cashMovements } = await import('../lib/transactions/cashFlow.ts');
aliases.deregister();

const day = '2026-12-20';
const invoice = { id: 'a', type: 'sale_invoice', date: day, grandTotal: 100, status: 'unpaid', items: [] };

test('daily sales, credits, due dates and settlement links stay separate', () => {
  const rows = [
    { ...invoice, returnedTotal: 10, amountPaid: 25, dueDate: day },
    { ...invoice, type: 'sales_credit_note', id: 'credit', returnOfId: 'a', grandTotal: 10 },
    { ...invoice, id: 'b', date: '2026-11-04', dueDate: '2026-11-05', amountPaid: 20 },
    { ...invoice, id: 'receipt', type: 'payment_in', linkedInvoiceId: 'b', grandTotal: 20, amountPaid: 20 },
    { ...invoice, id: 'paid', status: 'paid', amountPaid: 100 },
    { ...invoice, id: 'draft', status: 'draft' }, { ...invoice, id: 'cancel', status: 'cancelled' },
    { ...invoice, id: 'bill', type: 'purchase_invoice', amountPaid: 10 },
  ];
  const expenses = [{ id: 'e', date: day, amount: 15 }, { id: 'loss', date: day, amount: 10, isInventoryLoss: true }];
  const g = dailyReview(day, rows, cashMovements(rows, expenses), [], expenses, 'receipts');
  assert.equal(g.sales.paise, 19000);
  assert.equal(g.receipts.paise, 14500);
  assert.ok(g.receipts.rows.some(row => row.href === '/sales/b'));
  assert.equal(g.expenses.paise, 1500);
  assert.equal(g.payments.paise, 1000);
  assert.equal(g.suppliers.paise, 9000);
  assert.equal(g.today.paise, 6500);
  assert.equal(g.overdue.paise, 8000);
  assert.equal(g.customers.paise, 14500);
});

test('unknown partial payment, missing due date and product-only stock alerts', () => {
  const item = { type: 'product', currentStock: 2, lowStockAlertLimit: 2 };
  const g = dailyReview(day, [invoice, { ...invoice, status: 'partially_paid' }], [],
    [item, { ...item, type: 'service' }, { ...item, currentStock: 3 }], []);
  assert.equal(g.customers.incomplete, true);
  assert.equal(g.overdue.count, 0);
  assert.equal(g.stock.count, 1);
});

test('close compares signed balances exactly and rejects invalid amounts', () => {
  assert.deepEqual(compareClose('-2.25', '0.1', 234), { expected: 9, difference: 1 });
  for (const input of ['', 'NaN', '0.005', '1e3']) assert.equal(compareClose(input, '0', 0), null);
});

test('100,000 invoices contribute to totals with only one page of details allocated', () => {
  const rows = Array.from({ length: 100000 }, (_, i) => ({ ...invoice, id: String(i) }));
  const g = dailyReview(day, rows, [], [], [], 'customers', 99980);
  assert.equal(g.sales.paise, 1000000000);
  assert.equal(g.sales.rows.length, 0);
  assert.equal(g.customers.count, 100000);
  assert.equal(g.customers.rows.length, 20);
  assert.equal(g.customers.rows[0].href, '/sales/99980');
});
