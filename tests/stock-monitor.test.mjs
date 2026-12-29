import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const aliases = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { accumulate, movementPage, matches, stockReport } = await import('../lib/inventory/monitor.ts');
aliases.deregister();

const today = '2026-03-01';
const day = n => new Date(Date.parse(today) - 86400000 * n).toISOString();
const sale = (age, quantity = 1, changes = {}) => ({
  date: day(age), type: 'sale_invoice', status: 'paid', items: [{ itemId: 'a', quantity }], ...changes,
});
const item = { id: 'a', type: 'product', currentStock: 1, purchasePrice: 99.98 };
const report = (records, items = [item]) => stockReport(items, new Map(), movementPage(records, today), today);
const row = (...records) => report(records).rows[0];

test('30-day net pace ignores future, draft, cancelled and unrelated activity', () => {
  const result = row(sale(0, 0.1), sale(29, 0.3), sale(30), sale(-1), sale(1, 1, { status: 'draft' }),
    sale(1, 1, { status: 'cancelled' }), sale(1, 1, { type: 'estimate' }),
    sale(0, 0.1, { type: 'sales_credit_note' }));
  assert.equal(result.days, 100);
  assert.ok(matches(result, 'excess'));
  assert.equal(result.group, 'slow');
  assert.equal(row(sale(1), sale(0, 2, { type: 'sales_credit_note' })).days, null);
  assert.equal(row(sale(1, 1)).days, 30);
});

test('frequency counts distinct days across pages and repeated lines', () => {
  const data = new Map();
  for (let i = 0; i < 10; i++) {
    for (const [id, delta] of movementPage([sale(i), sale(i)], today)) accumulate(data, id, delta);
    const result = stockReport([item], new Map(), data, today).rows[0];
    assert.equal(result.group, i < 2 ? 'slow' : i < 9 ? 'regular' : 'fast');
    assert.equal(result.sold, 2 * (i + 1));
  }
});

test('idle cost uses current stock, excludes unknown costs, new products and services', () => {
  assert.equal(row(sale(89)).group, 'quiet');
  assert.equal(row(sale(179)).group, 'dormant');
  assert.equal(row(sale(180)).group, 'unseen');
  assert.equal(row().group, 'unseen');
  const result = report([sale(90, 1, { items: ['a', 'b'].map(itemId => ({ itemId, quantity: 1 })) })],
    [{ ...item, currentStock: 0.25 }, { ...item, id: 'b', purchasePrice: 0 }, { ...item, type: 'service' }]);
  assert.equal(result.rows.length, 2);
  assert.equal(result.dormant, 2);
  assert.equal(result.missing, 1);
  assert.equal(result.blocked, 2500);
});

test('count discrepancies suppress forecasts and stockout signals respect exact boundaries', () => {
  const result = report([sale(0, 30)], [0, 7, 8, 90, 91, -1].map(currentStock => ({ ...item, currentStock })));
  assert.equal(result.invalid, 1);
  assert.equal(result.urgent, 2);
  assert.equal(result.excess, 1);
  assert.equal(result.rows.at(-1).days, null);
  assert.throws(() => row(sale(0, 0.0000001)));
});
