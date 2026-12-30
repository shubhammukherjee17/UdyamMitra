import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assistantSales, recordedTax } from '../lib/parties/ledger.ts';
import { processLocalQuery } from '../lib/ai/localChatEngine.ts';
import { loginDestination } from '../lib/loginDestination.ts';

const now = new Date('2026-12-28T18:30:00Z');
const sale = (grandTotal, overrides = {}) => ({ grandTotal, type: 'sale_invoice', status: 'paid', date: '2026-12-29', ...overrides });
const rows = [sale(100), sale(200, { type: 'purchase_invoice' }), sale(300, { status: 'cancelled' }), sale(400, { date: '2026-12-01' })];

test('correct daily, monthly and all-time sales with complete coverage only', () => {
  const sales = assistantSales(rows, now, true);
  assert.equal(sales.netPurchases, 20000);
  assert.equal(sales.documents, 2);
  assert.match(processLocalQuery('Show sales today', { sales }), /2026-12-29.*IST[\s\S]*₹100\n/);
  assert.match(processLocalQuery('What are my total sales?', { sales }), /₹500\n/);
  assert.match(processLocalQuery('Sales this month', { sales }), /₹500\n/);
  assert.equal(assistantSales(Array(16).fill(sale(100)), now).all, 160000);
  assert.equal(assistantSales(rows, new Date(+now - 1)).daily, 0);
  assert.equal(assistantSales([sale(0, { date: 'bad' })], now), undefined);
  for (const query of ['sales today', 'Who owes me?', 'Who do I owe?', 'low stock', 'revenue last year', 'sales today for Anita']) {
    assert.doesNotMatch(processLocalQuery(query, { recentTransactions: rows }), /₹|settled|healthy/i);
  }
});

test('credit notes can make net sales negative, payments and drafts never inflate it', () => {
  const sales = assistantSales([sale(3.05, { status: 'partial', amountPaid: 1 }), sale(3.15, { type: 'sales_credit_note' }),
    sale(100, { status: 'draft' }), sale(1, { type: 'payment_in' }), sale(3, { type: 'estimate' })], now);
  assert.equal(sales.daily, -10);
  assert.match(processLocalQuery('sales today', { sales }), /−₹0.1/);
});

test('a reminder cannot silently choose the wrong party or chase a payable', () => {
  const parties = [{ name: 'Anita', currentBalance: -123 }, { name: 'Vendor', currentBalance: 222 }];
  for (const name of ['Unknown', 'Vendor', '']) assert.doesNotMatch(processLocalQuery('Draft reminder for ' + name, { parties }), /₹/);
});

test('100,000 posted invoices preserve paise across the entire loaded ledger', () => {
  const sales = assistantSales(Array(100000).fill(sale(1.01)), now);
  assert.equal(sales.daily, 10100000);
  assert.equal(sales.documents, 100000);
});

test('recorded GST reverses posted notes and excludes cancelled and draft documents', () => {
  const tax = (type, taxAmountTotal, status = 'paid') => ({ type, taxAmountTotal, status });
  assert.deepEqual(recordedTax([
    tax('sale_invoice', 12.05), tax('sales_credit_note', 2.04),
    tax('purchase_invoice', 17), tax('purchase_debit_note', 3.95),
    tax('sale_invoice', 80, 'cancelled'), tax('purchase_invoice', 10, 'draft'),
  ]), { output: 10.01, input: 13.05, difference: -3.04 });
  assert.equal(recordedTax([tax('sale_invoice', undefined)]), undefined);
});

test('return destinations are static allowlisted paths', () => {
  assert.equal(loginDestination('sales'), '/sales');
  assert.equal(loginDestination('subscribe:starter-yearly'), '/subscribe?plan=starter-yearly');
  assert.equal(loginDestination('subscribe:starter-yearly&next=evil'), '/dashboard');
  for (const path of ['//other.example', 'https://other.example', 'sales?next=x', 'sales/../login', null]) {
    assert.equal(loginDestination(path), '/dashboard');
  }
});
