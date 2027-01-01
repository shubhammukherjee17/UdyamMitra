import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { accumulator, analyze, merge, pack, postSale, postExpense } = await import('../../lib/reports/performance.ts');
hooks.deregister();
const line = { name: 'Chai', itemId: 'x', quantity: 2, purchasePrice: 30, netAmount: 100 };
const sale = { type: 'sale_invoice', partyId: 'p', partyName: 'Kiran', status: 'unpaid',
  subTotal: 120, discountTotal: 20, grandTotal: 118, taxAmountTotal: 18, items: [line] };

const book = accumulator();
const size = 1000000;
const start = performance.now();
let peakBytes = 0;
for (let offset = 0; offset < size; offset += 1000) {
  const page = accumulator();
  for (let i = offset; i < offset + 1000; i++) {
    const n = i % 100000;
    postSale(page, { ...sale, partyId: 'p' + n, items: [{ ...line, itemId: 'i' + n }] },
      i < size / 2 ? 'current' : 'prior');
  }
  postExpense(page, { categoryId: 'rent', categoryName: 'Rent', amount: 100 }, 'current');
  const data = JSON.stringify(pack(page));
  peakBytes = Math.max(peakBytes, Buffer.byteLength(data));
  merge(book, JSON.parse(data));
}
const reduceMs = Math.round(performance.now() - start);
const rank = performance.now();
const report = analyze(book);
const rankMs = Math.round(performance.now() - rank);
assert.ok(peakBytes < 150000, 'Synthetic summary page grew unexpectedly');
assert.equal(report.products.length, 100000);
assert.equal(report.customers.length, 100000);
assert.equal(report.current.net, 1990000000);
assert.equal(report.change, -10000000);
assert.equal(report.products[0].value, 20000);
assert.equal(report.customers.at(-1).delta, 0);
console.log({ invoices: size, products: report.products.length, customers: report.customers.length,
  reduceMs, rankMs, peakBytes, heapMB: Math.round(process.memoryUsage().heapUsed / 1048576) });
