import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { accumulator, analyze, merge, pack, postSale, postExpense } = await import('../lib/reports/performance.ts');
hooks.deregister();
const line = { name: 'Chai', itemId: 'x', quantity: 2, purchasePrice: 30, netAmount: 100 };
const sale = { type: 'sale_invoice', partyId: 'p', partyName: 'Kiran', status: 'unpaid',
  subTotal: 120, discountTotal: 20, grandTotal: 118, taxAmountTotal: 18, items: [line] };

test('profit excludes GST and uses net sales and stored cost regardless of payment', () => {
  const b = accumulator();
  postSale(b, sale, 'current');
  for (const status of ['draft', 'cancelled']) postSale(b, { ...sale, status }, 'current');
  for (const type of ['payment_in','purchase_invoice','purchase_debit_note','estimate'])
    postSale(b, { ...sale, type }, 'current');
  const r = analyze(b);
  assert.equal(r.current.revenue, 10000);
  assert.equal(r.current.net, 4000);
  assert.equal(r.current.margin, 40);
  assert.equal(r.best.name, 'Kiran');
});
test('partial credits reverse their allocated paise once even for sales in an earlier period', () => {
  const b = accumulator();
  postSale(b, sale, 'prior');
  postSale(b, { ...sale, type: 'sales_credit_note', subTotal: 50, discountTotal: 0,
    items: [{ ...line, quantity: 1, returnedCost: 30.01, netAmount: 50 }] }, 'current');
  const r = analyze(b);
  assert.equal(r.current.credits, 5000);
  assert.equal(r.current.cost, -3001);
  assert.equal(r.current.net, -1999);
  assert.equal(r.current.margin, null);
  assert.equal(r.change, -5999);
});
test('inventory losses reduce item contribution and net once, overhead stays unallocated', () => {
  const b = accumulator();
  postSale(b, sale, 'current');
  postExpense(b, { paymentMethod: 'inventory_loss', lostItemId: 'x', amount: 45 }, 'current');
  postExpense(b, { categoryId: 'r', categoryName: 'Rent', amount: 60 }, 'current');
  postExpense(b, { categoryId: 'r', categoryName: 'Rent', amount: 5 }, 'prior');
  const r = analyze(b);
  assert.equal(r.customers[0].value, 4000);
  assert.equal(r.loss.value, -500);
  assert.equal(r.current.net, -6500);
  assert.equal(r.rise.delta, 5500);
  assert.equal(r.change, r.salesChange - r.costChange - r.spendChange);
});
test('missing costs and zero-cost services are provisional and never become suggested top customers', () => {
  for (const purchasePrice of [undefined, 0]) {
    const b = accumulator();
    postSale(b, { ...sale, items: [{ ...line, purchasePrice }] }, 'current');
    const r = analyze(b);
    assert.equal(r.current.review, 1);
    assert.equal(r.best, undefined);
  }
});
test('inconsistent legacy lines retain invoice totals and cannot inflate product rankings', () => {
  const b = accumulator();
  postSale(b, { ...sale, subTotal: 95 }, 'current');
  const r = analyze(b);
  assert.equal(r.current.net, 1500);
  assert.equal(r.products[0].id, 'unallocated');
  assert.equal(r.current.review, 1);
});
test('merging pages respects IDs, equal names, walk-ins and fractional costs', () => {
  const b = accumulator();
  for (const partyId of ['p','q','walk-in','p']) {
    const page = accumulator();
    postSale(page, { ...sale, partyId, items: [{ ...line, quantity: 0.25, purchasePrice: 10.02 }] }, 'current');
    merge(b, JSON.parse(JSON.stringify(pack(page))));
  }
  const r = analyze(b);
  assert.equal(r.customers.length, 3);
  assert.equal(r.best.id, 'party:p');
  assert.equal(r.products[0].value, 4 * 9749);
  assert.equal(r.current.invoices, 4);
});
test('unsafe amounts and corrupt negative costs fail closed', () => {
  assert.throws(() => postExpense(accumulator(), { amount: 1e20 }, 'current'));
  assert.throws(() => postSale(accumulator(), { ...sale, items: [{ ...line, purchasePrice: -3 }] }, 'current'));
  assert.equal(analyze(accumulator()).current.margin, null);
});
