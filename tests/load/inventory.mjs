import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const aliases = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { catalogSearch, matchesStock } = await import('../../lib/inventory/search.ts');
const { planSaleStock } = await import('../../lib/sales/stock.ts');
aliases.deregister();

const size = 100000;
const items = Array.from({ length: size }, (_, i) => ({
  id: String(i), name: 'Product ' + i, barcode: '000' + String(i).padStart(6, '0'),
  variant: i % 2 ? 'Green' : 'Blue', batchNumber: 'LOT-' + i % 1000,
  type: 'product', currentStock: i % 50, lowStockAlertLimit: 5,
}));
let at = performance.now();
const search = catalogSearch(items);
console.log('Catalog build', size, Math.round(performance.now() - at), 'ms');
const samples = [];
for (let i = 0; i < 1000; i++) {
  const item = items[(i * 7919) % size];
  at = performance.now();
  const rows = search(item.barcode);
  samples.push(performance.now() - at);
  assert.deepEqual(rows, [item]);
}
samples.sort((a,b) => a - b);
console.log('Barcode lookup ms', { requests: samples.length, median: samples[499], p95: samples[949] });
for (const term of ['green lot-255', 'product', '0000012', 'LOT-23 blue', 'not-found']) {
  const words = term.toLowerCase().split(' ');
  const expected = items.filter(item => {
    const label = [item.name, item.variant, 'Batch ' + item.batchNumber, item.barcode].join(' ').toLowerCase();
    return words.every(word => label.includes(word));
  });
  at = performance.now();
  const rows = search(term);
  console.log('Query', term, rows.length, 'results', (performance.now() - at).toFixed(2), 'ms');
  assert.deepEqual(rows.map(item => item.id), expected.map(item => item.id));
}
const godowns = new Map();
for (const [view, count] of [['low', 12000], ['empty', 2000], ['check', 0]]) {
  const filtered = items.filter(item => matchesStock(item, view, '2026-12-30', godowns));
  assert.equal(filtered.length, count);
}
const ids = Array.from({ length: 10000 }, (_, i) => 'site-' + i);
const item = { ...items[0], currentStock: 10000, stockByGodown: ids.map(godownId => ({ godownId, quantity: 1 })) };
at = performance.now();
const sale = planSaleStock(item, [], 10000 * 1000000, ids);
const undo = planSaleStock(sale.item, sale.allocations, 0, ids);
console.log('Allocate and restore 10,000 locations in memory', Math.round(performance.now() - at), 'ms');
assert.equal(sale.item.currentStock, 0);
assert.equal(undo.item.currentStock, 10000);
assert.deepEqual(undo.item.stockByGodown, item.stockByGodown);
