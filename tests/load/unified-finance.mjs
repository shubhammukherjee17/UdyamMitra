import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { assistantSales } = await import('../../lib/parties/ledger.ts');
const { accumulator, postSale, postExpense, metrics } = await import('../../lib/reports/performance.ts');
const { dailyReview } = await import('../../lib/workspace/daily.ts');
const { emptyBrief, salesActivity, expenseActivity } = await import('../../lib/reminders/briefing.ts');
hooks.deregister();
const day = '2027-01-01';
const now = new Date('2026-12-31T18:30:00Z');
const line = { itemId:'tea', netAmount:100, purchasePrice:30, quantity:2, name:'Tea' };
const sale = { id:'sale', type:'sale_invoice', status:'partially_paid', date:day, number:'A', partyId:'p',
  grandTotal:118, taxAmountTotal:18, amountPaid:20, subTotal:120, discountTotal:20, items:[line] };
const credit = { ...sale, id:'credit', type:'sales_credit_note', returnOfId:'sale', status:'paid',
  grandTotal:29.5, taxAmountTotal:4.5, amountPaid:0, subTotal:25, discountTotal:0,
  items:[{ ...line, netAmount:25, quantity:0.5, returnedCost:15.01 }] };
const costs = [{ id:'rent', categoryName:'Rent', amount:10.01, date:day },
  { id:'loss', categoryName:'Loss', amount:2, paymentMethod:'inventory_loss', date:day }];

// Stream pages through independent consumers. Keep the working set bounded.
const start = performance.now();
const book = accumulator(), briefing = emptyBrief('2027-01-02');
let dailySales = 0, revenue = 0, assistantTotal = 0, assistantRevenue = 0;
const count = 1000000;
for (let i = 0; i < count; i += 1000) {
  const rows = Array.from({ length: 1000 }, (_, j) => ({ ...(j % 5 === 0 ? credit : sale), id:String(i + j) }));
  const daily = dailyReview(day, rows, [], [], []);
  const ai = assistantSales(rows, now);
  dailySales += daily.sales.paise;
  revenue += daily.revenue;
  assistantTotal += ai.daily;
  assistantRevenue += ai.revenue.daily;
  for (const row of rows) {
    salesActivity(briefing, row);
    postSale(book, row, 'current', 'totals');
  }
  for (let j = 0; j < 100; j++) {
    const e = costs[j % 2];
    postExpense(book, e, 'current', 'totals');
    expenseActivity(briefing, e);
  }
}
const totals = metrics(book.current);
assert.equal(dailySales, 800000 * 11800 - 200000 * 2950);
assert.equal(assistantTotal, dailySales);
assert.equal(revenue, 800000 * 10000 - 200000 * 2500);
assert.equal(assistantRevenue, revenue);
assert.equal(briefing.sales, revenue);
assert.equal(briefing.review, 0);
assert.equal(totals.revenue, revenue);
assert.equal(totals.cost, 800000 * 6000 - 200000 * 1501);
assert.equal(totals.operating, 50000 * 1001);
assert.equal(totals.operating, briefing.expenses);
assert.equal(totals.loss, briefing.losses);
assert.equal(totals.net, revenue - totals.cost - 50000 * 1201);
assert.equal(book.products.size + book.customers.size + book.expenses.size, 0);
console.log({ documents:count, expenses:100000, netPaise:totals.net, ms:Math.round(performance.now() - start) });
