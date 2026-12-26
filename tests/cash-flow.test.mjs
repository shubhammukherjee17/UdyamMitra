import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const aliases = registerHooks({
  resolve(name, context, nextResolve) {
    return nextResolve(name.startsWith('@/') ? new URL(`../${name.slice(2)}.ts`, import.meta.url).href : name, context);
  },
});
const { cashDay, cashMovements, cashTotals, dailyCashTotals, visibleCashTotals } = await import('../lib/transactions/cashFlow.ts');

test('daily buckets agree with individual ledger scans for sparse days and fractional amounts', () => {
  const days = ['2026-12-01', '2026-12-02', '2026-12-03'];
  const movements = [
    { day: days[0], direction: 'inflow', paise: 101 },
    { day: days[0], direction: 'outflow', paise: 2 },
    { day: days[2], direction: 'outflow', paise: 202 },
    { day: '2026-11-30', direction: 'outflow', paise: 999 },
  ];
  assert.deepEqual(dailyCashTotals(movements, days), days.map(day => cashTotals(movements, { start: day, end: day })));
});
aliases.deregister();

const posted = (row) => ({ status: 'paid', partyId: 'buyer', items: [], ...row });
const opening = posted({ id:'sale', type:'sale_invoice', status:'partially_paid', amountPaid:80.10, grandTotal:100,
  date:'2026-11-30T00:00:00.000Z', items:[{itemId:'rice'}] });
const first = posted({ id:'initial', type:'payment_in', grandTotal:30.10, linkedInvoiceId:'sale', date:opening.date,
  paymentSource:'at_invoice' });
const later = posted({ id:'later', type:'payment_in', grandTotal:50, linkedInvoiceId:'sale', date:'2026-12-02T07:00:00.000Z',
  paymentSource:'collection' });
const bill = posted({ id:'bill', type:'purchase_invoice', partyId:'vendor', grandTotal:120, amountPaid:40.01,
  date:'2026-11-30', items:[{itemId:'rice'}] });
const vendorPayment = posted({
  id:'vendor-payment', type:'payment_out', partyId:'vendor', grandTotal:40.01, date:'2026-12-02', linkedInvoiceId:'bill',
});
const expenses = [
  { id:'rent', partyId:'vendor', date:'2026-12-02', amount:12.31 },
  { id:'stock-loss', date:'2026-12-02', amount:200, isInventoryLoss:true },
];
const nov = { start:'2026-11-01', end:'2026-11-30' };
const dec = { start:'2026-12-01', end:'2026-12-31' };

test('cash reports count linked payments once in the month each payment was made', () => {
  const movements = cashMovements([opening, first, later, later, bill, vendorPayment], expenses);
  assert.deepEqual(cashTotals(movements, nov), {inflows:30.10, outflows:0, net:30.10});
  assert.deepEqual(cashTotals(movements, dec), {inflows:50, outflows:52.32, net:-2.32});
  assert.deepEqual(cashTotals(movements), {inflows:80.10, outflows:52.32, net:27.78});
  assert.deepEqual(cashTotals(movements, {start:'2026-12-02', end:'2026-12-02'}), cashTotals(movements, dec));
});

test('item and party filters resolve a linked payment using its original invoice outside the selected period', () => {
  const rows = cashMovements([opening, first, later, bill, vendorPayment], expenses);
  assert.deepEqual(cashTotals(rows, {...dec, itemId:'rice'}), {inflows:50,outflows:40.01,net:9.99});
  assert.deepEqual(cashTotals(rows, {...dec, partyId:'buyer',itemId:'rice'}), {inflows:50,outflows:0,net:50});
  assert.deepEqual(cashTotals(rows, {...dec, partyId:'vendor'}), {inflows:0,outflows:52.32,net:-52.32});
  assert.deepEqual(cashTotals(rows, {...dec, itemId:'other'}), {inflows:0,outflows:0,net:0});
});

test('legacy receipts preserve the unmatched paid amount without a second linked movement', () => {
  const legacy = posted({ ...opening, amountPaid:55.65 });
  const fullLegacy = posted({ id:'legacy-paid',type:'sale_invoice',grandTotal:21.12,date:'2026-12-02' });
  const standalone = posted({ id:'advance',type:'payment_in',grandTotal:10.01,date:'2026-12-02' });
  const rows = cashMovements([legacy, first, fullLegacy, standalone]);
  assert.equal(cashTotals(rows, nov).inflows,55.65);
  assert.equal(cashTotals(rows, dec).inflows,31.13);
});

test('drafts, cancelled transactions and non-cash losses stay out of operating cash flow', () => {
  const cancelled = posted({...opening, status:'cancelled'});
  const draft = posted({id:'draft',type:'purchase_invoice',status:'draft',amountPaid:80,date:opening.date});
  const rows = cashMovements([cancelled, draft, first, later, posted({...vendorPayment,status:'cancelled'})], [
    {id:'noncash', date:opening.date, amount:20, paymentMethod:'inventory_loss'},
  ]);
  assert.deepEqual(cashTotals(rows), {inflows:0,outflows:0,net:0});
});

test('cash flow preserves date-picker days and keeps missing totals unavailable', () => {
  const previousZone = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  try {
    assert.equal(cashDay('2026-12-01T00:00:00.000Z'),'2026-12-01');
    assert.equal(cashDay('2026-12-01T00:00:00.000Z',true),'2026-11-30');
    assert.equal(cashDay('2026-12-01'),'2026-12-01');
    assert.equal(cashDay('invalid'),'');
  } finally {
    if (previousZone === undefined) delete process.env.TZ;
    else process.env.TZ = previousZone;
  }
  assert.deepEqual(visibleCashTotals({inflows:50,outflows:21,net:29},{inflows:true,outflows:false}),
    {inflows:50,outflows:null,net:null});
});
