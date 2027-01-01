import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const aliases = registerHooks({
  resolve(name, context, next) {
    return next(name.startsWith('@/') ? new URL('../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { evidence, mergeEvidence, compareSuppliers } = await import('../lib/inventory/suppliers.ts');
aliases.deregister();

const day = '2026-12-10';
const vendors = ['east','west','north'].map(id => ({ type: 'vendor', id, name: id }));
const line = (itemId, rate, quantity = 1, discount = 0) => ({
  itemId, rate, quantity, unit: 'KG', discount, taxRate: 5, netAmount: quantity * rate - discount,
});
const bill = (partyId, items, extra = {}) => ({ type: 'purchase_invoice', partyId, items, date: day, status: 'paid', ...extra });
const pick = id => ({ row: { item: { id, taxRate: 5 } }, quantity: 2, cents: 2100 });
function analyze(pages, selected = [pick('a')]) {
  const history = new Map();
  const units = new Map(selected.map(({ row }) => [row.item.id, 'KG']));
  for (const records of pages) mergeEvidence(history, evidence(records, new Set(units.keys()), day), units);
  return compareSuppliers(history, selected, vendors);
}

test('same day weighted net cost combines pages and uses the two latest purchase days', () => {
  const [quote] = analyze([
    [bill('east', [line('a', 10, 0.5, 1)]), bill('east', [line('a', 12)], { date: '2026-10-10' })],
    [bill('east', [line('a', 6, 1.5)]), bill('east', [line('a', 11)], { date: '2026-11-12' })],
  ]);
  assert.deepEqual(quote.rates.get('a'), { rate: 6.5, date: day, previous: 11 });
  assert.equal(quote.total, 1365);
  assert.equal(quote.difference, 735);
});

test('partial price lists never undercut comparable baskets and missing baseline hides savings', () => {
  const offers = analyze([[bill('east', [line('a', 1)]), bill('north', [line('a', 10), line('b', 11)]),
    bill('west', [line('a', 8), line('b', 10)])]], [pick('a'), { ...pick('b'), cents: null }]);
  assert.deepEqual(offers.map(v => v.id), ['west','north','east']);
  assert.equal(offers[2].total, null);
  assert.ok(offers.every(v => v.difference === null));
});

test('returns, invalid units and prices, unknown vendors, drafts, future and cancelled bills are excluded', () => {
  const valid = [line('a', 5)];
  assert.deepEqual(analyze([[bill('walk-in', valid), bill('gone', valid), bill('east', valid, { returnedUnits: [1] }),
    bill('east', valid, { status: 'draft' }), bill('east', valid, { status: 'cancelled' }),
    bill('east', valid, { date: '2027-01-01' }), bill('east', [{ ...valid[0], unit: 'PCS' }]),
    bill('east', [{ ...valid[0], netAmount: 1 }])]]), []);
});

test('completed orders count once by final linked bill even when the last receipt covers other products', () => {
  const order = { id: 'po', type: 'purchase_order', partyId: 'west', status: 'fully_billed', date: '2026-12-01',
    items: [line('a', 10), line('b', 2)], orderReceivedUnits: [1000000, 1000000], dueDate: '2026-12-08' };
  const [q] = analyze([[bill('west', [line('b', 2)], { linkedPurchaseBillId: 'po' })],
    [bill('west', [line('a', 10)], { date: '2026-12-05', linkedPurchaseBillId: 'po' }), order]]);
  assert.equal(q.completed, 1);
  assert.equal(q.onTime, 0);
});
