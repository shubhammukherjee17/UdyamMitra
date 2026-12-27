import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const aliases = registerHooks({
  resolve(name, context, nextResolve) {
    return nextResolve(name.startsWith('@/') ? new URL(`../${name.slice(2)}.ts`, import.meta.url).href : name, context);
  },
});
const { buildFinancialReports } = await import('../lib/reports/financial.ts');
const { createReportDataset, reportExportRows } = await import('../lib/reports/datasets.ts');
const { cashMovements } = await import('../lib/transactions/cashFlow.ts');
aliases.deregister();

const filters = { start:'2026-11-01', end:'2026-11-30', partyId:'all', itemId:'all' };
const today = '2026-12-02';
const availability = { sales:true, purchases:true, parties:true, inventory:true, expenses:true, banking:true };
const rice = { itemId:'rice', name:'Rice', quantity:2, rate:70, discount:20, netAmount:120, taxRate:18, taxAmount:21.6, totalAmount:141.6, purchasePrice:30 };
const service = { itemId:'service', name:'Delivery', quantity:1, rate:60, discount:0, netAmount:60, taxRate:18, taxAmount:10.8, totalAmount:70.8, purchasePrice:0 };
const sale = { id:'sale', type:'sale_invoice', status:'partially_paid', date:'2026-11-01T00:00:00.000Z', number:'SALE',
  partyId:'buyer', partyName:'Buyer', subTotal:200, discountTotal:20, taxAmountTotal:32.4, grandTotal:212.4, amountPaid:80, items:[rice,service] };
const prior = { ...sale, id:'prior', date:'2026-10-31', number:'PRIOR', status:'paid', grandTotal:100, amountPaid:100, subTotal:110,
  discountTotal:10, taxAmountTotal:0, items:[{ ...rice, quantity:1, purchasePrice:35, taxAmount:0 }] };
const first = { ...sale, id:'first', type:'payment_in', status:'paid', number:'RECEIPT', linkedInvoiceId:'sale', amountPaid:30,
  grandTotal:30, paymentSource:'at_invoice', items:[] };
const later = { ...first, id:'later', date:'2026-12-01T09:00:00.000Z', amountPaid:50, grandTotal:50, paymentSource:'collection' };
const bill = { ...sale, id:'bill', date:'2026-11-30', number:'BILL', type:'purchase_invoice', partyId:'vendor', partyName:'Vendor',
  subTotal:100, discountTotal:10, taxAmountTotal:16.2, grandTotal:106.2, amountPaid:20,
  items:[{ ...rice, rate:50, discount:10, netAmount:90, taxAmount:16.2, totalAmount:106.2 }] };
const vendorPayment = { ...bill, id:'vendor-payment', type:'payment_out', status:'paid', grandTotal:20, amountPaid:20, linkedInvoiceId:'bill', items:[] };
const transactions = [later, prior, sale, first, bill, vendorPayment,
  { ...sale, id:'draft', status:'draft', number:'DRAFT' }, { ...bill, id:'cancelled', status:'cancelled', number:'CANCELLED' }];
const expenses = [
  { id:'rent', date:'2026-11-30T00:00:00.000Z', amount:10, categoryName:'Rent', paymentMethod:'cash' },
  { id:'loss', date:'2026-11-30', amount:5, categoryName:'Loss', isInventoryLoss:true, lostItemId:'rice' },
  { id:'previousRent', date:'2026-10-31', amount:12, categoryName:'Rent' },
  { id:'previousLoss', date:'2026-10-31', amount:3, categoryName:'Loss', isInventoryLoss:true },
];
const data = {
  transactions, expenses, availability, movements:cashMovements(transactions, expenses),
  parties:[{id:'buyer',name:'Buyer',type:'customer',openingBalance:-10},{id:'vendor',name:'Vendor',type:'vendor',openingBalance:0}],
  accounts:[{id:'cash',currentBalance:1000}],
  items:[{id:'rice',name:'Rice',type:'product',unit:'kg',currentStock:8,purchasePrice:30},
    {id:'salt',name:'Salt',type:'product',unit:'kg',currentStock:3,purchasePrice:20},
    {id:'service',name:'Delivery',type:'service',unit:'pcs',currentStock:40,purchasePrice:0}],
};
const reports = (changes = {}, input = data) => buildFinancialReports(input, {...filters,...changes}, today,'buyer');

test('10,000 invoices and 5,000 receipts reconcile across cash, P&L, GST, balances and aging', () => {
  const parties = Array.from({ length: 100 }, (_, i) => ({
    id: 'customer-' + i, type: 'customer', name: 'Customer ' + i, openingBalance: 0,
  }));
  const rows = [];
  for (let i = 0; i < 10000; i++) {
    const id = 'sale-' + i;
    const partyId = parties[i % parties.length].id;
    const paid = i % 2 === 0;
    const invoice = { ...sale, id, partyId, status: paid ? 'paid' : 'partially_paid', amountPaid: 30 };
    if (paid) delete invoice.amountPaid;
    else rows.push({ ...first, id: 'receipt-' + i, partyId, linkedInvoiceId: id });
    rows.push(invoice);
  }
  const result = reports({ end: today }, { ...data, parties, transactions: rows, movements: cashMovements(rows), expenses: [] });
  assert.equal(result.cash.inflows, 1212000);
  assert.equal(result.balance.receivable, 912000);
  assert.equal(result.balance.payable, 0);
  assert.equal(result.aging.length, 50);
  assert.equal(result.outputGST, 324000);
  assert.equal(result.pnl.revenue, 1800000);
  assert.equal(result.pnl.net, 1200000);
});

test('Cancelled invoices and draft bills cannot leave orphan payments in reports or aging', () => {
  const rows = [{ ...sale, status: 'cancelled' }, first, { ...bill, status: 'draft' },
    { ...first, id: 'out', type: 'payment_out', linkedInvoiceId: 'bill', partyId: 'vendor' }];
  const result = reports({}, { ...data, transactions: rows, movements: cashMovements(rows),
    parties: data.parties.map(p => ({ ...p, openingBalance: 0 })) });
  assert.equal(result.ledger.closingBalance, 0);
  assert.equal(result.balance.receivable, 0);
  assert.equal(result.balance.payable, 0);
  assert.deepEqual(result.aging, []);
  assert.deepEqual(result.tx, []);
  assert.equal(result.outputGST, 0);
  assert.equal(result.inputGST, 0);
  assert.equal(result.pnl.revenue, 0);
});
function dataset(type, changes = {}, input = data) {
  const selected = {...filters,...changes};
  return createReportDataset(type, reports(changes,input), selected,today,input.availability,{item:'Rice',party:'Buyer'});
}

test('fixed ledger ties P&L, previous-period expenses, cash flow and register totals to the same period', () => {
  const report = reports();
  assert.deepEqual(report.pnl,{revenue:180,cogs:60,gross:120,operating:10,losses:5,net:105});
  assert.equal(report.priorProfit,50);
  assert.deepEqual(report.cash,{inflows:30,outflows:30,net:0});
  assert.deepEqual(dataset('sales_register').rows, [['2026-11-01','SALE','Buyer',180,32.4,212.4]]);
  assert.deepEqual(dataset('purchase_register').rows, [['2026-11-30','BILL','Vendor',90,16.2,106.2]]);
  assert.deepEqual(reportExportRows(dataset('gst')).map(row => row.Amount),[180,32.4,90,16.2]);
  assert.deepEqual(reportExportRows(dataset('tax_summary')), [{
    'GST Rate':18,'Output Taxable Value':180,'Output GST':32.4,'Input Taxable Value':90,'Input GST':16.2,
  }]);
});

test('only applied filters determine selected line values and current stock does not use date or party', () => {
  assert.deepEqual(reports({itemId:'rice'}).pnl,{revenue:120,cogs:60,gross:60,operating:0,losses:5,net:55});
  assert.deepEqual(dataset('sales_register',{itemId:'rice'}).rows[0].slice(-3),[120,21.6,141.6]);
  assert.deepEqual(dataset('stock',{itemId:'rice',start:'2020-01-01',end:'2020-01-01',partyId:'buyer'}).rows, [
    ['Rice',8,'kg',30,240],['Total Value','','','',240],
  ]);
  assert.deepEqual(dataset('dead_stock').rows.map(row=>row[0]),['Rice','Salt']);
});

test('aging and historical ledgers do not move a later receipt into the earlier invoice date', () => {
  const report = reports();
  assert.equal(report.aging.find(row=>row.party.id==='buyer').totalOutstanding,192.4);
  assert.equal(report.ledger.openingBalance,-10);
  assert.equal(report.ledger.closingBalance,-192.4);
  assert.equal(report.ledger.entries.some(row=>row.id==='later'),false);
  const afterPayment = reports({start:'2026-12-01',end:'2026-12-01'});
  assert.equal(afterPayment.aging.find(row=>row.party.id==='buyer').totalOutstanding,142.4);
  assert.equal(afterPayment.ledger.openingBalance,-192.4);
  assert.equal(afterPayment.ledger.closingBalance,-142.4);
});

test('balance sheet balances current holdings and restricted reports preserve unavailable amounts', () => {
  const report = reports({itemId:'rice',partyId:'buyer'});
  assert.deepEqual(report.balance,{bank:1000,inventory:300,receivable:142.4,payable:86.2,gst:16.2,assets:1442.4,liabilities:102.4,equity:1340});
  const dataWithLimitedAccess = {...data,availability:{...availability,inventory:false,expenses:false,purchases:false}};
  assert.equal(reportExportRows(dataset('pnl',{},dataWithLimitedAccess)).find(row=>row.Metric==='Net Profit').Amount,'Unavailable');
  assert.equal(reportExportRows(dataset('balance_sheet',{},dataWithLimitedAccess)).find(row=>row.Metric==='Owner Equity').Amount,'Unavailable');
  assert.equal(dataset('stock',{},dataWithLimitedAccess).rows.length,0);
});

test('empty and paginated reports retain column definitions and exports retain all filtered rows', () => {
  assert.deepEqual(dataset('sales_register',{partyId:'none'}).columns.map(column=>column.label),['Date','Bill No','Party Name','Taxable Value','Tax Amount','Grand Total']);
  const rows = Array.from({length:15},(_,index)=>({...sale,id:'extra-'+index,number:'Extra-'+index}));
  const register = dataset('sales_register',{}, {...data,transactions:rows});
  assert.equal(reportExportRows(register).length,15);
  assert.equal(reportExportRows(register).at(-1)['Bill No'],'Extra-14');
});
