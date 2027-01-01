import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { businessHealth } = await import('../../lib/workspace/businessHealth.ts');
hooks.deregister();
const today = '2027-01-31';
const line = { itemId: 'x', netAmount: 100, purchasePrice: 40, quantity: 1 };
const sale = { date: today, type: 'sale_invoice', dueDate: '2027-02-01', grandTotal: 100,
  amountPaid: 0, status: 'unpaid', subTotal: 100, items: [line] };
const item = { type: 'product', currentStock: 10, lowStockAlertLimit: 2 };
const rent = { date: today, amount: 10, categoryId: 'r', categoryName: 'Rent' };
const old = { ...rent, date: '2027-01-01' };
const base = { today, opening: 10000, records: [sale], expenses: [old, rent], movements: [], items: [item], schedules: [] };

const count = 1000000;
const records = Array.from({ length: count }, (_, i) => ({
  ...sale, id: String(i), status: i % 10 ? 'paid' : 'unpaid', amountPaid: i % 10 ? 100 : 0,
}));
const items = Array.from({ length: 100000 }, (_, i) => ({ ...item, currentStock: i === 1 ? 0 : 10 }));
const expenses = Array.from({ length: 100000 }, (_, i) => ({ ...(i % 2 ? rent : old), id: String(i) }));
const movements = Array.from({ length: 100000 }, (_, i) => ({
  recordId: String(i), direction: 'outflow', expense: true, day: '2027-01-10', paise: 1000,
}));
const start = performance.now();
const report = businessHealth({ ...base, records, items, expenses, movements });
const elapsed = Math.round(performance.now() - start);
assert.equal(report.coverage, 5);
assert.equal(report.score, 49);
assert.deepEqual(report.alerts.map(s => s.area), ['stock']);
assert.match(report.signals.find(s => s.area === 'collections').message, /1,00,00,000/);
console.log({ invoices: count, items: items.length, expenses: expenses.length, movements: movements.length,
  elapsedMs: elapsed, heapMB: Math.round(process.memoryUsage().heapUsed / 1048576) });
