import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const aliases = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { accumulate, movementPage, stockReport } = await import('../../lib/inventory/monitor.ts');
const { forecastModels, forecastReport } = await import('../../lib/inventory/forecast.ts');
const { defaults, purchasePlan } = await import('../../lib/inventory/replenishment.ts');
aliases.deregister();

const count = 100000;
const today = '2027-01-01';
const items = Array.from({ length: count }, (_, i) => ({
  id: String(i), type: 'product', unit: 'PCS', currentStock: 5, purchasePrice: 10, taxRate: 5,
  lowStockAlertLimit: 0, batchExpiry: i % 2 ? undefined : '2027-01-03',
}));
const history = new Map();
const start = performance.now();
for (let week = 0; week < 10; week++) {
  const date = new Date(Date.parse(today) - (6 + week * 7) * 86400000).toISOString();
  for (let offset = 0; offset < count; offset += 200) {
    const records = items.slice(offset, offset + 200).map(item => ({
      date, status: 'paid', type: 'sale_invoice', items: [{ itemId: item.id, quantity: 2 }],
    }));
    for (const [id, change] of movementPage(records, today)) accumulate(history, id, change);
  }
}
const rows = stockReport(items, new Map(), history, today).rows;
const ready = performance.now();
const models = forecastModels(rows, history);
const fitted = performance.now();
const report = forecastReport(rows, models, today, 30);
const projected = performance.now();
const plan = purchasePlan(rows, new Map(), defaults, { models, today });
const finished = performance.now();
assert.equal(models.size, count);
assert.ok(report.lines.every(line => line.demand === 10000000 && line.model.error === 0 &&
  line.gap === (line.expiryAlert ? 8000000 : 5000000)));
assert.equal(report.expiry, 50000);
assert.equal(report.exposed, 150000000);
assert.equal(plan.review, 50000);
assert.equal(plan.buy, 0);
console.log({ records: count * 10, products: count, historyMs: Math.round(ready - start),
  fitMs: Math.round(fitted - ready), reportMs: Math.round(projected - fitted),
  planMs: Math.round(finished - projected), heapMB: Math.round(process.memoryUsage().heapUsed / 1048576) });
