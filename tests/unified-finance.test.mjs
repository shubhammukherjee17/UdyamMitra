import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { assistantSales, bookDay, documentRevenue, bookToday } = await import('../lib/parties/ledger.ts');
const { accumulator, postSale, postExpense, metrics } = await import('../lib/reports/performance.ts');
const { dailyReview } = await import('../lib/workspace/daily.ts');
const { emptyBrief, salesActivity, expenseActivity } = await import('../lib/reminders/briefing.ts');
const { businessHealth } = await import('../lib/workspace/businessHealth.ts');
const { cashInputs } = await import('../lib/reports/cashForecast.ts');
const { buildFinancialReports } = await import('../lib/reports/financial.ts');
const { createReportDataset } = await import('../lib/reports/datasets.ts');
const { postingDay, cashMovements } = await import('../lib/transactions/cashFlow.ts');
const { processLocalQuery } = await import('../lib/ai/localChatEngine.ts');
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
const filters = { start:day, end:day, partyId:'all', itemId:'all' };
const availability = { sales:true, purchases:true, inventory:true, parties:true, expenses:true, banking:true };
function financial(transactions, expenses = []) {
  return buildFinancialReports({ availability, transactions, expenses, items:[], parties:[], accounts:[],
    movements:cashMovements(transactions, expenses) }, filters, day, '');
}

test('one ledger reconciles across dashboard, local AI, briefing, P&L, performance and health', () => {
  const records = [sale, credit, {...sale, id:'draft', status:'draft'}, {...sale, id:'void', status:'cancelled'}];
  const report = financial(records, costs);
  const book = accumulator(), briefing = emptyBrief('2027-01-02');
  for (const row of records) { postSale(book, row, 'current'); salesActivity(briefing, row); }
  for (const e of costs) { postExpense(book, e, 'current'); expenseActivity(briefing, e); }
  const movements = cashMovements(records, costs);
  const daily = dailyReview(day, records, movements, [], costs);
  const sales = assistantSales(records, now);
  assert.deepEqual(report.salesTotals, { base:75, tax:13.5, invoiced:88.5, conflicts:0 });
  assert.deepEqual(report.pnl, { revenue:75, cogs:44.99, gross:30.01, operating:10.01, losses:2, net:18 });
  assert.equal(metrics(book.current).net, 1800);
  assert.equal(briefing.expenses, daily.expenses.paise);
  assert.equal(briefing.losses, 200);
  assert.equal(daily.receipts.paise, 2000);
  assert.equal(report.cash.net, 9.99);
  assert.equal(briefing.sales, daily.revenue);
  assert.equal(sales.daily, daily.sales.paise);
  assert.equal(sales.revenue.daily, 7500);
  assert.match(processLocalQuery('Revenue today', { sales }), /₹75/);
  assert.match(processLocalQuery('Sales today', { sales }), /₹88.5/);
  const health = businessHealth({ today:day, opening:100, records, movements, expenses:costs, schedules:[], items:[] });
  assert.match(health.signals.find(x => x.area === 'profit').message, /₹18/);
});

test('legacy lines, fractional discounts, corrupt inputs and missing costs remain distinguishable', () => {
  const legacy = { ...sale, subTotal:undefined };
  const report = financial([legacy]);
  assert.equal(report.pnl.revenue, 100);
  const register = createReportDataset('sales_register', report, filters, day, availability, {});
  assert.equal(register.rows[0][3], 100);
  assert.equal(documentRevenue({...sale,subTotal:10.075,discountTotal:0.005}),1007);
  assert.equal(financial([{...sale,discountTotal:121}]).pnl.net, null);
  assert.equal(financial([{...sale,items:[]}]).quality.review, 1);
  const bad = {...sale,grandTotal:119};
  assert.equal(assistantSales([bad],now), undefined);
  assert.equal(financial([bad]).salesTotals.conflicts,1);
  assert.equal(assistantSales([{ ...sale, date:'2027-02-30' }],now), undefined);
});

test('IST cutoff is consistent for timed collections and entered dates stay fixed', () => {
  assert.equal(bookToday(now), day);
  assert.equal(postingDay({ paymentSource:'collection', date:now.toISOString() }), day);
  assert.equal(bookDay(now.toISOString()), '2026-12-31');
  assert.equal(postingDay({ paymentSource:'collection', date:new Date(+now - 1).toISOString() }), '2026-12-31');
});

test('collection delay backtest uses only older receipt data to estimate later delays', () => {
  const receipt = (day, collectionDue) => ({ day, collectionDue, direction:'inflow', paise:100 });
  const older = Array(5).fill(receipt('2026-12-01','2026-11-29'));
  const recent = Array(6).fill(receipt('2026-12-30','2026-12-22'));
  const result = cashInputs(day, [], [...older,...recent], [], []);
  assert.equal(result.lag,8);
  assert.deepEqual(result.validation,{ expected:2, tested:6, trained:5, meanError:6 });
  assert.equal(cashInputs(day, [], recent, [], []).validation,null);
});
