import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const aliases = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { evidence, mergeEvidence, compareSuppliers } = await import('../../lib/inventory/suppliers.ts');
aliases.deregister();

const size = 100000;
const catalog = Array.from({ length: size }, (_, i) => ({ id: String(i), taxRate: 5 }));
const selected = catalog.slice(0, 100).map(item => ({ row: { item }, quantity: 10, cents: 10500 }));
const parties = Array.from({ length: 1000 }, (_, i) => ({ id: 'v' + i, name: 'Vendor ' + i, type: 'vendor' }));
const history = new Map();
const units = new Map(selected.map(({ row }) => [row.item.id, 'PCS']));
const ids = new Set(units.keys());
const start = performance.now();
for (let i = 0; i < 10000; i++) {
  const vendor = i % 1000;
  const rate = 6 + vendor % 10;
  const records = Array.from({ length: 100 }, (_, n) => ({
    partyId: parties[vendor].id, type: 'purchase_invoice', status: 'paid', date: '2026-12-10',
    items: [{ itemId: catalog[n].id, unit: 'PCS', rate, netAmount: rate, discount: 0, quantity: 1, taxRate: 5 },
      { itemId: catalog[100 + (i * 100 + n) % (size - 100)].id, unit: 'KG' }],
  }));
  mergeEvidence(history, evidence(records, ids, '2026-12-10'), units);
}
const ready = performance.now();
const result = compareSuppliers(history, selected, parties);
const finish = performance.now();
assert.equal(result.length, 1000);
assert.equal(result[0].total, 630000);
assert.equal(result[0].difference, 420000);
assert.ok(result.every(q => q.rates.size === 100 && q.total === (6 + Number(q.id.slice(1)) % 10) * 105000));
console.log({ bills: 1000000, lines: 2000000, suppliers: result.length, selected: selected.length,
  aggregateMs: Math.round(ready - start), compareMs: Math.round(finish - ready), heapMB: Math.round(process.memoryUsage().heapUsed / 1048576) });
