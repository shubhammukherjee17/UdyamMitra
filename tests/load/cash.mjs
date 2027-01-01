import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { cashInputs, projectCash } = await import('../../lib/reports/cashForecast.ts');

hooks.deregister();
const today = '2027-01-31';
const sale = { id: 'a', type: 'sale_invoice', status: 'partially_paid', grandTotal: 100, amountPaid: 25,
  returnedTotal: 15, date: '2027-01-01', dueDate: today };
const bill = { ...sale, id: 'b', type: 'purchase_invoice', dueDate: undefined };
const settings = { days: 7, opening: 5000, reserve: 1000, percent: 100, delay: 0, overhead: false };

const records = 1000000;
function* invoices() {
  for (let i = 0; i < records; i++) yield i % 2 ? sale : bill;
}
const before = performance.now();
const inputs = cashInputs(today, invoices(), [], [], []);
const reduced = performance.now();
for (let i = 0; i < 1000; i++) {
  const row = projectCash(inputs, { ...settings, days: 90, percent: i % 2 ? 50 : 100 });
  assert.equal(row.incoming, (i % 2 ? 1500 : 3000) * records);
  assert.equal(row.outgoing, 3000 * records);
  assert.equal(row.balance, settings.opening + row.incoming - row.outgoing);
}
console.log({ records, aggregationMs: Math.round(reduced - before), scenarios: 1000,
  scenariosMs: Math.round(performance.now() - reduced), heapMB: Math.round(process.memoryUsage().heapUsed / 1048576) });
