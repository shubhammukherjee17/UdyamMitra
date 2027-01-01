import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { businessHealth } = await import('../lib/workspace/businessHealth.ts');
hooks.deregister();
const today = '2027-01-31';
const line = { itemId: 'x', netAmount: 100, purchasePrice: 40, quantity: 1 };
const sale = { date: today, type: 'sale_invoice', dueDate: '2027-02-01', grandTotal: 100,
  amountPaid: 0, status: 'unpaid', subTotal: 100, items: [line] };
const bill = { date: today, type: 'purchase_invoice', grandTotal: 150, amountPaid: 0, status: 'unpaid' };
const item = { type: 'product', currentStock: 10, lowStockAlertLimit: 2 };
const rent = { date: today, amount: 10, categoryId: 'r', categoryName: 'Rent' };
const old = { ...rent, date: '2027-01-01' };
const base = { today, opening: 10000, records: [sale], expenses: [old, rent], movements: [], items: [item], schedules: [] };

const area = (report, key) => report.signals.find(s => s.area === key);
test('healthy business scores 100 while empty and sparse workspaces do not get a score', () => {
  const result = businessHealth(base);
  assert.equal(result.score, 100);
  assert.equal(result.coverage, 5);
  assert.equal(result.alerts.length, 0);
  assert.equal(businessHealth({ ...base, records: [], expenses: [] }).score, null);
  const sparse = businessHealth({ ...base, items: [], expenses: [], opening: null });
  assert.equal(sparse.score, null);
  assert.equal(sparse.coverage, 2);
});
test('the earliest cash gap outranks overdue sales and cannot be averaged away', () => {
  const r = businessHealth({ ...base, records: [bill, { ...sale, date: '2027-01-29', dueDate: '2027-01-30' }] });
  assert.equal(r.score, 49);
  assert.deepEqual(r.alerts.map(s => s.area), ['cash', 'collections']);
  assert.match(r.alerts[0].message, /₹50.00/);
});
test('a sale just outside the current period still affects overdue balances but not current profit', () => {
  const r = businessHealth({ ...base, records: [bill, { ...sale, date: '2027-01-01', dueDate: '2027-01-30' }] });
  assert.equal(r.score, 30);
  assert.deepEqual(r.alerts.map(s => s.area), ['cash', 'collections', 'profit']);
});
test('stress case and recurring schedules catch risk hidden by timely receipts', () => {
  const schedule = { kind: 'expenses', id: 'a', status: 'active', nextDate: '2027-02-03', startDate: '2027-02-03',
    frequency: 'monthly', template: { amount: 150 } };
  const r = businessHealth({ ...base, schedules: [schedule] });
  assert.equal(r.score, 85);
  assert.equal(area(r, 'cash').level, 'watch');
  assert.equal(area(businessHealth({ ...base, schedules: null }), 'cash').level, 'invalid');
});
test('collections use remaining balances after credits, with an inclusive 25% threshold', () => {
  const late = { ...sale, date: '2027-01-02', dueDate: '2027-01-30', returnedTotal: 50, amountPaid: 25 };
  const result = businessHealth({ ...base, records: [late, { ...sale, amountPaid: 25 }] });
  assert.equal(area(result, 'collections').level, 'urgent');
  const lower = businessHealth({ ...base, records: [late, sale] });
  assert.equal(area(lower, 'collections').level, 'watch');
  assert.equal(lower.score, 90);
});
test('stock counts do not include services and expired products take priority over low stock', () => {
  const risk = items => area(businessHealth({ ...base, items }), 'stock').level;
  assert.equal(risk([{ ...item, type: 'service' }]), 'missing');
  assert.equal(risk([{ ...item, batchExpiry: '2027-02-14' }]), 'watch');
  assert.equal(risk([{ ...item, batchExpiry: '2027-01-30' }]), 'urgent');
  assert.equal(risk([{ ...item, currentStock: 0 }]), 'urgent');
  assert.equal(risk([{ ...item, currentStock: -1 }]), 'invalid');
  assert.equal(risk([{ ...item, batchExpiry: '2027-02-30' }]), 'invalid');
});
test('unreliable costs block the score but preserve independent priorities', () => {
  const report = businessHealth({ ...base, records: [bill, { ...sale, items: [{ ...line, purchasePrice: 0 }] }] });
  assert.equal(report.score, null);
  assert.equal(report.invalid, true);
  assert.equal(report.alerts[0].area, 'cash');
});
test('profit decline uses equal periods and excludes cancelled sales and future expenses', () => {
  const records = [sale, { ...sale, date: '2027-01-01', items: [{ ...line, purchasePrice: 20 }] }, { ...sale, status: 'cancelled' }];
  const report = businessHealth({ ...base, records, expenses: [old, rent, { ...rent, date: '2027-02-01', amount: 100 }] });
  assert.equal(area(report, 'profit').level, 'watch');
  assert.match(area(report, 'profit').message, /₹50.00.*₹70.00/);
});
test('category spikes surface despite flat spending, inventory losses stay out of recurring spend', () => {
  const fuel = { ...rent, categoryId: 'f', categoryName: 'Fuel', amount: 5 };
  const expenses = [old, { ...rent, amount: 5 }, fuel, { ...rent, isInventoryLoss: true }];
  const r = businessHealth({ ...base, expenses });
  assert.equal(area(r, 'spending').level, 'watch');
  assert.match(area(r, 'spending').message, /Fuel/);
  assert.equal(area(businessHealth({ ...base, expenses: [old, { ...rent, amount: 15 }] }), 'spending').level, 'urgent');
});
test('missing inventory is excluded from weights and invalid payments cannot yield a healthy score', () => {
  const report = businessHealth({ ...base, records: [{ ...sale, dueDate: undefined }], items: [] });
  assert.equal(report.score, 88);
  assert.equal(businessHealth({ ...base, records: [{ ...sale, grandTotal: NaN }] }).score, null);
});
