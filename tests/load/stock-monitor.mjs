import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const aliases = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { accumulate, movementPage, matches, stockReport } = await import('../../lib/inventory/monitor.ts');
const { defaults, purchasePlan, openSupply, mergeSupply } = await import('../../lib/inventory/replenishment.ts');
aliases.deregister();

const today = '2026-12-25';
const items = Array.from({ length: 100000 }, (_, i) => ({
  id: String(i), type: 'product', currentStock: i % 2 ? 100 : 1, purchasePrice: 19.99, unit: 'PCS', taxRate: 5,
}));
const start = performance.now();
const movements = new Map();
for (let offset = 0; offset < 1000000; offset += 200) {
  const batch = Array.from({ length: 200 }, (_, i) => ({
    date: today, type: offset >= 900000 ? 'sales_credit_note' : 'sale_invoice', status: 'posted',
    items: [{ itemId: items[(offset + i) % items.length].id, quantity: 1 }],
  }));
  for (const [id, delta] of movementPage(batch, today)) accumulate(movements, id, delta);
}
const ready = performance.now();
const report = stockReport(items, new Map(), movements, today);
const end = performance.now();
assert.equal(movements.size, 100000);
assert.equal(report.urgent, 50000);
assert.equal(report.excess, 50000);
assert.ok(report.rows.every(row => matches(row, 'slow') && row.sold === 9 && row.credits === 1 &&
  row.days === (row.onHand === 1 ? 4 : 375)));
const supply = new Map();
for (let i = 0; i < items.length; i += 200) {
  const orders = items.slice(i, i + 200).map(({ id }) => ({
    type: 'purchase_order', status: 'partially_billed', orderReceivedUnits: [1000000],
    items: [{ itemId: id, quantity: 2 }],
  }));
  for (const [id, amount] of openSupply(orders, today)) mergeSupply(supply, id, amount);
}
const ordersReady = performance.now();
const plan = purchasePlan(report.rows, supply, defaults);
const finished = performance.now();
assert.equal(plan.buy, 50000);
assert.equal(plan.total, 50000 * 10495);
assert.ok(plan.lines.every(l => l.incoming === 1 && l.quantity === (l.row.onHand === 1 ? 5 : 0)));
console.log({ partialOrders: supply.size, ordersMs: Math.round(ordersReady - end), planMs: Math.round(finished - ordersReady) });
console.log({ products: items.length, records: 1000000, aggregationMs: Math.round(ready - start),
  reportMs: Math.round(end - ready), heapMB: Math.round(process.memoryUsage().heapUsed / 1048576) });
