import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const aliases = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { accumulate, movementPage, matches, stockReport } = await import('../../lib/inventory/monitor.ts');
aliases.deregister();

const today = '2026-12-25';
const items = Array.from({ length: 100000 }, (_, i) => ({
  id: String(i), type: 'product', currentStock: i % 2 ? 100 : 1, purchasePrice: 19.99,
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
console.log({ products: items.length, records: 1000000, aggregationMs: Math.round(ready - start),
  reportMs: Math.round(end - ready), heapMB: Math.round(process.memoryUsage().heapUsed / 1048576) });
