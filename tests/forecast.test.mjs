import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const aliases = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { accumulate, movementPage, stockReport } = await import('../lib/inventory/monitor.ts');
const { forecastModel, forecastModels, forecastReport, expectedUnits, depletion } = await import('../lib/inventory/forecast.ts');
const { defaults, purchasePlan } = await import('../lib/inventory/replenishment.ts');
aliases.deregister();

const today = '2027-01-01';
const million = 1000000;
const daily = fn => Object.fromEntries(Array.from({ length: 70 }, (_, i) => [i + 1, million * fn(i + 1)]));
const steady = daily(() => 1);
const item = { type: 'product', id: 'a', currentStock: 10, purchasePrice: 9.99, lowStockAlertLimit: 2, taxRate: 5, unit: 'PCS' };
const rows = (...items) => stockReport(items, new Map(), new Map(), today).rows;
const models = new Map([['a', forecastModel(steady)]]);
const tx = (age, quantity, type = 'sale_invoice') => ({ date: new Date(Date.parse(today) - age * 86400000).toISOString(),
  status: 'paid', type, items: [{ itemId: 'a', quantity }] });

test('completed days and returns merge across page boundaries without affecting thirty-day totals', () => {
  const movements = movementPage([tx(0, 100), tx(1, 0.5), tx(70, 8), tx(71, 8), tx(-1, 1)], today);
  const page = movementPage([tx(1, 0.25, 'sales_credit_note'), tx(70, 3, 'sales_credit_note')], today);
  accumulate(movements, 'a', page.get('a'));
  assert.deepEqual(movements.get('a').daily, { 1: 250000, 70: 5000000 });
  assert.equal(movements.get('a').sold, 100500000);
  assert.equal(movements.get('a').credits, 250000);
});

test('weekly peaks use the correct day across calendar boundaries, with no early depletion', () => {
  const model = forecastModel(daily(age => age % 7 === 6 ? 4 : 0));
  assert.equal(model.method, 'Weekday pattern');
  assert.equal(model.error, 0);
  assert.equal(expectedUnits(model, 1), 4 * million);
  assert.equal(expectedUnits(model, 7), 4 * million);
  assert.equal(expectedUnits(model, 30), 20 * million);
  assert.equal(depletion(model, 5 * million, 30), 8);
  assert.equal(depletion(model, 5 * million, 7), null);
});

test('recent level shifts favour short windows and ties favour the stable average', () => {
  const recent = forecastModel(daily(age => age <= 42 ? 3 : 1));
  assert.equal(recent.method, '4-week average');
  assert.equal(expectedUnits(recent, 90), 270 * million);
  assert.equal(forecastModel(steady).method, '8-week average');
  assert.equal(forecastModel(daily(age => age <= 21 ? 9 : 0)), null);
  assert.equal(forecastModel(daily(age => age <= 28 ? 1 : 0)).error, null);
  assert.equal(forecastModel(daily(age => age <= 28 ? 0 : 1)), null);
  assert.equal(forecastModel(daily(() => -1)), null);
});

test('negative weekday totals reduce overall pace without forecasting negative demand', () => {
  const model = forecastModel(daily(age => age % 7 === 6 ? 4 : age % 7 === 5 ? -1 : 0));
  assert.equal(expectedUnits(model, 7), 3 * million);
  for (let d = 1; d <= 90; d++) assert.ok(expectedUnits(model, d) >= expectedUnits(model, d - 1));
});

test('expiry removes projected leftovers from usable stock and avoids double-counting capital', () => {
  const result = forecastReport(rows({ ...item, batchExpiry: '2027-01-04' }), models, today, 7);
  assert.equal(result.exposed, 6993);
  assert.equal(result.tied, 0);
  assert.equal(result.lines[0].gap, 4 * million);
  assert.equal(result.lines[0].risk, 7 * million);
  assert.equal(result.lines[0].days, 3);
  assert.equal(forecastReport(rows(item), models, today, 7).tied, 999);
  assert.equal(forecastReport(rows({ ...item, purchasePrice: 0 }), models, today, 7).missing, 1);
});

test('unmodelled batches are flagged without assigning speculative losses', () => {
  const result = forecastReport(rows({ ...item, batchExpiry: '2027-01-05' },
    { ...item, id: 'b', batchExpiry: '2026-12-31' }, { ...item, id: 'c', currentStock: -1 },
    { ...item, id: 'd', type: 'service' }), new Map(), today, 7);
  assert.equal(result.expiry, 2);
  assert.equal(result.review, 3);
  assert.equal(result.exposed, 9990);
  assert.equal(result.shortages, 0);
  assert.equal(forecastModels(rows({ ...item, currentStock: -1 }), new Map([['a', { daily: steady }]])).size, 0);
});

test('forecast purchase plan deducts inbound orders and blocks expiring batches and unknown demand', () => {
  const supply = new Map([['a', { units: million, overdue: 0 }]]);
  const plan = (changes, data = models) => purchasePlan(rows({ ...item, currentStock: 9, ...changes }), supply, defaults, { models: data, today });
  assert.equal(plan({}).lines[0].quantity, 14);
  assert.equal(plan({ batchExpiry: '2027-01-25' }).review, 1);
  assert.equal(plan({}, new Map()).review, 1);
  assert.equal(plan({ currentStock: 14 }).lines[0].days, 5);
});
