import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const {emptyBrief,salesActivity,expenseActivity,expiryActivity,obligations,priorities}=await import('../../lib/reminders/briefing.ts');
hooks.deregister();
const day = '2027-01-01';
const invoice = { type:'sale_invoice', status:'partially_paid', date:'2026-12-31', dueDate:day,
  subTotal:120, discountTotal:20, grandTotal:118, amountPaid:18, returnedTotal:10 };

const t = emptyBrief(day);
const start = performance.now();
for (let i = 0; i < 1000000; i++) {
  salesActivity(t, invoice);
  obligations(t, invoice);
  if (i % 10 === 0) {
    expenseActivity(t, {date:t.yesterday, amount:1.01});
    expiryActivity(t, {type:'product', currentStock:1});
  }
}
assert.deepEqual(t, {...emptyBrief(day), saleCount:1000000, sales:10000000000,
  due:9000000000, expenses:10100000, expiring:100000});
assert.equal(priorities(t).length, 2);
const bytes = Buffer.byteLength(JSON.stringify(t));
assert.ok(bytes < 512);
console.log({ invoices:1000000, expenses:100000, products:100000, bytes, ms:Math.round(performance.now()-start) });
