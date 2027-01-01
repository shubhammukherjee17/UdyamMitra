import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { cashInputs, projectCash } = await import('../lib/reports/cashForecast.ts');
const { cashMovements } = await import('../lib/transactions/cashFlow.ts');
hooks.deregister();
const today = '2027-01-31';
const sale = { id: 'a', type: 'sale_invoice', status: 'partially_paid', grandTotal: 100, amountPaid: 25,
  returnedTotal: 15, date: '2027-01-01', dueDate: today };
const bill = { ...sale, id: 'b', type: 'purchase_invoice', dueDate: undefined };
const settings = { days: 7, opening: 5000, reserve: 1000, percent: 100, delay: 0, overhead: false };

function prepare(rows = [], expenses = [], schedules = []) {
  return cashInputs(today, rows, cashMovements(rows, expenses), expenses, schedules);
}
const schedule = { id: 'rent', kind: 'expenses', sourceId: 'source', status: 'active', template: { amount: 12.34 },
  frequency: 'monthly', startDate: today, nextDate: today };
test('open amounts exclude payments and credits, cancelled invoices, drafts and non-cash notes', () => {
  const input = prepare([sale, bill, { ...bill, id: 'c', status: 'draft' }, { ...sale, id: 'd', status: 'cancelled' },
    { ...sale, id: 'e', type: 'sales_credit_note' }]);
  const report = projectCash(input, settings);
  assert.equal(report.sales, 6000);
  assert.equal(report.bills, 6000);
  assert.equal(report.balance, 5000);
  assert.equal(report.first, '');
  assert.equal(input.immediate, 6000);
});
test('undated and overdue customer balances do not fund spending', () => {
  const input = prepare([{ ...sale, dueDate: undefined }, { ...sale, id: 'over', dueDate: '2027-01-30' }, bill]);
  assert.equal(input.overdue, 6000);
  assert.equal(input.undated, 6000);
  const r = projectCash(input, settings);
  assert.equal(r.first, today);
  assert.equal(r.gap, 2000);
  assert.equal(r.balance, -1000);
});
test('collection timing respects inclusive boundaries, delays, percentage and initial deficits', () => {
  const input = prepare([{ ...sale, dueDate: '2027-02-06T00:00:00.000Z' }]);
  assert.equal(projectCash(input, { ...settings, delay: 1 }).sales, 0);
  const r = projectCash(input, { ...settings, opening: -20, percent: 75 });
  assert.equal(r.daily[6].received, 4500);
  assert.equal(r.gap, 1020);
  assert.equal(r.lowDate, today);
});
test('weekly and month-end expenses preserve anchor dates and skip posted periods', () => {
  const rows = [{ id: 'x', date: today, amount: 12.34, recurringScheduleId: 'rent', recurringPeriod: today }];
  const input = prepare([], rows, [schedule, { ...schedule, status: 'cancelled' }]);
  const r = projectCash(input, { ...settings, days: 90 });
  assert.deepEqual(r.daily.filter(d => d.paid).map(d => d.date), ['2027-02-28','2027-03-31','2027-04-30']);
  const late = prepare([], [], [{ ...schedule, startDate: '2027-01-24', nextDate: '2027-01-24', frequency: 'weekly' }]);
  assert.equal(late.backlog, 1234);
  assert.equal(late.days[0].recurring, 2468);
});
test('optional spending excludes inventory losses, recurring costs, source expenses and today', () => {
  const input = prepare([], ['source','ordinary','loss','posted','today'].map(id => ({
    id, date: id === 'today' ? today : '2027-01-10', amount: 56, isInventoryLoss: id === 'loss',
    recurringScheduleId: id === 'posted' ? 'rent' : undefined,
  })), [schedule]);
  assert.equal(input.overhead, 5600);
  assert.equal(input.history[1].outgoing, 16800);
  assert.equal(projectCash(input, { ...settings, overhead: true }).expenses, 700);
});
test('a future paid bill and linked payment only hit cash once', () => {
  const input = prepare([{ ...bill, date: '2027-02-01', status: 'paid', amountPaid: 100, returnedTotal: 0 },
    { id: 'p', date: '2027-02-01', type: 'payment_out', linkedInvoiceId: 'b', grandTotal: 100, status: 'paid' }]);
  assert.equal(projectCash(input, settings).outgoing, 10000);
});
test('delay suggestion requires five linked receipts, ignores unlinked and upfront payments and resists outliers', () => {
  const rows = [0, 2, 3, 5, 23].flatMap((lag, i) => [
    { ...sale, id: 's' + i, dueDate: '2027-01-05', partyId: 'p', amountPaid: 85 },
    { type: 'payment_in', id: 'r' + i, linkedInvoiceId: 's' + i, partyId: 'p',
      paymentSource: 'collection', date: '2027-01-' + String(5 + lag).padStart(2, '0'), grandTotal: 85, status: 'paid' },
  ]);
  assert.equal(prepare(rows.slice(0, 8)).lag, null);
  const result = prepare([...rows, { ...rows[1], id: 'other', partyId: 'other' },
    { ...rows[1], id: 'upfront', paymentSource: 'at_invoice' }]);
  assert.equal(result.samples, 5);
  assert.equal(result.lag, 3);
});
test('invalid dates, unsupported ranges and unsafe balances fail closed', () => {
  assert.throws(() => prepare([{ ...sale, dueDate: '2027-02-30' }]));
  assert.throws(() => prepare([{ ...sale, returnedTotal: 120 }]));
  assert.throws(() => projectCash(prepare([sale]), { ...settings, opening: Number.MAX_SAFE_INTEGER }));
  assert.throws(() => projectCash(prepare(), { ...settings, percent: 101 }));
});
