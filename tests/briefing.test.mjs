import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const {emptyBrief,briefingDay,salesActivity,expenseActivity,expiryActivity,obligations,priorities}=await import('../lib/reminders/briefing.ts');
hooks.deregister();
const day = '2027-01-01';
const invoice = { type:'sale_invoice', status:'partially_paid', date:'2026-12-31', dueDate:day,
  subTotal:120, discountTotal:20, grandTotal:118, amountPaid:18, returnedTotal:10 };

test('IST midnight, credits, returns and activity exclusions', () => {
  const t = emptyBrief(day);
  const midnight = Date.parse('2026-12-31T18:30Z');
  assert.equal(briefingDay(midnight - 1), t.yesterday);
  assert.equal(briefingDay(midnight), day);
  salesActivity(t, invoice);
  salesActivity(t, {...invoice, type:'sales_credit_note', subTotal:21.01});
  for (const status of ['draft','cancelled']) {
    salesActivity(t, {...invoice,status});
    obligations(t, {...invoice,status});
  }
  obligations(t, invoice);
  obligations(t, {...invoice,type:'purchase_invoice'});
  expenseActivity(t, {date:t.yesterday, amount:2, isInventoryLoss:true});
  expiryActivity(t, {type:'product', currentStock:0, openingStock:3});
  assert.deepEqual(t, {...emptyBrief(day), saleCount:1, sales:9899, due:9000, bills:9000, losses:200});
});
test('thresholds are inclusive with a valid baseline only', () => {
  const t = emptyBrief(day);
  t.expenses = 150;
  t.sales = 75;
  assert.deepEqual(priorities(t), []);
  t.priorExpenses = t.priorSales = 700;
  assert.equal(priorities(t).length, 2);
  obligations(t, {...invoice, dueDate:'2026-02-30'});
  assert.deepEqual(priorities(t).map(a => a.href), ['/reports']);
  t.sales = Number.MAX_SAFE_INTEGER;
  assert.throws(() => salesActivity(t, invoice), /range/);
});
