import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const aliases = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { stockReport } = await import('../lib/inventory/monitor.ts');
const { defaults, purchasePlan, openSupply, mergeSupply } = await import('../lib/inventory/replenishment.ts');
aliases.deregister();

const today = '2026-12-30';
const item = { id: 'a', type: 'product', currentStock: 10, unit: 'PCS', purchasePrice: 8, taxRate: 5, lowStockAlertLimit: 2 };
const order = { type: 'purchase_order', status: 'sent', items: [{ itemId: 'a', quantity: 8 }], dueDate: '2026-12-20' };
function report(changes = {}, orders = [], net = 60, policy = defaults) {
  const movement = new Map([['a', { sold: net * 1000000, credits: 0, days: 1, last: today }]]);
  const { rows } = stockReport([{ ...item, ...changes }], new Map(), movement, today);
  return purchasePlan(rows, openSupply(orders, today), policy);
}

test('partial receipts reduce open orders by line without counting closed or draft orders', () => {
  const partial = { ...order, status: 'partially_billed', orderReceivedUnits: [3000000] };
  const result = report({}, [partial, ...['fully_billed','cancelled','draft'].map(status => ({ ...order, status }))]);
  assert.equal(result.lines[0].quantity, 33);
  assert.equal(result.total, 27720);
  assert.equal(result.follow, 1);
  assert.equal(result.lines[0].overdue, 5);
  const supply = openSupply([partial], today);
  mergeSupply(supply, 'a', openSupply([order], today).get('a'));
  assert.equal(supply.get('a').units, 13000000);
  assert.equal(report({}, [partial, order]).buy, 0);
});

test('trigger, minimum, review cycle and lead time determine dates and quantities', () => {
  assert.equal(report({ currentStock: 20 }).lines[0].quantity, 28);
  assert.equal(report({ currentStock: 26 }).lines[0].days, 3);
  assert.equal(report({ currentStock: 0 }, [], 0).lines[0].quantity, 2);
  assert.equal(report({}, [], 0).buy, 0);
  assert.equal(report({}, [], 60, { ...defaults, cycle: 10 }).lines[0].quantity, 30);
  assert.throws(() => report({}, [], 60, { ...defaults, lead: -1 }));
  assert.throws(() => report({}, [], 60, { ...defaults, cycle: 0 }));
});

test('whole and fractional products round once and include tax in paise', () => {
  const product = { currentStock: 0.25, lowStockAlertLimit: 0, purchasePrice: 9.99 };
  assert.equal(report(product, [], 1).lines[0].quantity, 1);
  const kg = report({ ...product, unit: 'KG' }, [], 1);
  assert.equal(kg.lines[0].quantity, 0.55);
  assert.equal(kg.total, 576);
  assert.equal(report({ purchasePrice: 0 }).missing, 1);
  assert.equal(report({ taxRate: 101 }).missing, 1);
});

test('unsafe stock and uncertain receipts always need review', () => {
  assert.equal(report({ currentStock: -1 }).review, 1);
  for (const orderReceivedUnits of [undefined, [9000000], [], [0]]) {
    const result = report({}, [{ ...order, status: 'partially_billed', orderReceivedUnits }]);
    assert.equal(result.review, 1);
    assert.equal(result.buy, 0);
  }
});
