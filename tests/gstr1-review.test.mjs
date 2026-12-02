import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const aliases = registerHooks({
  resolve(name, context, nextResolve) {
    return nextResolve(name.startsWith('@/') ? new URL(`../${name.slice(2)}.ts`, import.meta.url).href : name, context);
  },
});
const { gstinSchema, gstMonthInvoices, gstr1ReviewSchema, prepareGstr1Review } = await import('../lib/reports/gstr1.ts');
aliases.deregister();

const supplierGstin = '27AAAAA0000A1Z2';
const buyerGstin = '29BBBBB0000B1ZP';
const secondSupplier = '07CCCCC0000C1ZM';
const firstLine = { itemId: 'rice', name: 'Rice', quantity: 2, netAmount: 100, taxRate: 5, taxAmount: 5, totalAmount: 105 };
const oddLine = { itemId: 'second', name: 'Goods', quantity: 1, netAmount: 0.05, taxRate: 18, taxAmount: 0.01, totalAmount: 0.06 };
const base = {
  id: 'a', type: 'sale_invoice', status: 'unpaid', date: '2025-02-28T00:00:00.000Z',
  number: 'SALE-1', partyId: 'buyer', items: [firstLine, oddLine], subTotal: 110.05,
  discountTotal: 10, taxAmountTotal: 5.01, grandTotal: 105.06,
};
const registered = {
  placeOfSupply: '27', buyer: 'registered', recipientGstin: buyerGstin,
  lines: { 0: { hsn: '100630', unit: 'KGS' }, 1: { hsn: '010129', unit: 'NOS' } },
};
const unregistered = { ...registered, buyer: 'unregistered', placeOfSupply: '29' };
const draftOptions = { supplierGstin, month: '2025-02', minimumHsnDigits: 6, transactions: [base], review: { a: registered } };

test('validates regular GSTIN check digits and derives the actual supplier and filing period', () => {
  for (const gstin of [supplierGstin, buyerGstin, secondSupplier]) assert.ok(gstinSchema.safeParse(gstin).success, gstin);
  assert.equal(gstinSchema.safeParse('27AAAAA0000A1Z0').success, false);
  const first = prepareGstr1Review({ ...draftOptions, supplierGstin: supplierGstin.toLowerCase() }).draft;
  assert.equal(first.supplierGstin, supplierGstin);
  assert.equal(first.filingPeriod, '022025');
  const next = prepareGstr1Review({
    ...draftOptions, supplierGstin: secondSupplier, month: '2024-08', transactions: [{ ...base, date: '2024-08-01' }],
  }).draft;
  assert.equal(next.supplierGstin, secondSupplier);
  assert.equal(next.filingPeriod, '082024');
  assert.equal(next.totals.igst, 5.01);
});

test('filters by whole month including its final day and excludes payments, drafts and cancelled invoices', () => {
  const rows = [base,
    { ...base, id: 'first', date: '2025-02-01' },
    { ...base, id: 'next', date: '2025-03-01' },
    { ...base, id: 'last', date: '2025-01-31' },
    { ...base, id: 'paid', type: 'payment_in' },
    { ...base, id: 'cancelled', status: 'cancelled' },
    { ...base, id: 'draft', status: 'draft' },
  ];
  assert.deepEqual(gstMonthInvoices(rows, '2025-02').map(row => row.id), ['a', 'first']);
});

test('reconciles mixed rates and odd paise on intra-state B2B even with a different buyer state', () => {
  const { draft } = prepareGstr1Review(draftOptions);
  assert.equal(draft.b2b[0].recipientGstin, buyerGstin);
  assert.equal(draft.b2b[0].placeOfSupply, '27');
  assert.equal(draft.b2b[0].value, 105.06);
  assert.deepEqual(draft.b2b[0].rates, [
    { rate: 5, taxable: 100, cgst: 2.5, stateOrUnionTerritoryTax: 2.5, igst: 0 },
    { rate: 18, taxable: 0.05, cgst: 0.01, stateOrUnionTerritoryTax: 0, igst: 0 },
  ]);
  assert.deepEqual(draft.totals, { taxable: 100.05, cgst: 2.51, stateOrUnionTerritoryTax: 2.5, igst: 0 });
  assert.equal(draft.hsn.b2b[0].hsn, '100630');
  assert.equal(draft.hsn.b2b[1].hsn, '010129');
  assert.deepEqual(draft.hsn.b2c, []);
});

test('separates interstate B2CL strictly above ₹1 lakh and groups B2CS by supply state and rate', () => {
  const make = (id, net, rate, tax) => ({
    ...base, id, number: id, subTotal: net, discountTotal: 0, taxAmountTotal: tax, grandTotal: net + tax,
    items: [{ ...firstLine, netAmount: net, taxRate: rate, taxAmount: tax, totalAmount: net + tax }],
  });
  const transactions = [make('over', 80000.01, 25, 20000), make('boundary', 80000, 25, 20000),
    make('small', 100, 25, 25), make('secondRate', 100, 5, 5), make('local', 90000, 25, 22500)];
  const { draft } = prepareGstr1Review({ ...draftOptions, transactions, review: {
    over: unregistered, boundary: unregistered, small: unregistered, secondRate: unregistered, local: { ...unregistered, placeOfSupply: '27' },
  } });
  assert.deepEqual(draft.b2cl.map(row => row.number), ['over']);
  assert.deepEqual(draft.b2cs.map(row => [row.placeOfSupply, row.rate, row.taxable, row.igst, row.cgst]), [
    ['29', 25, 80100, 20025, 0], ['29', 5, 100, 5, 0], ['27', 25, 90000, 0, 11250],
  ]);
  assert.equal(draft.hsn.b2c.find(row => row.rate === 25).quantity, 8);
});

test('blocks invalid header fields and keeps missing invoice fields in the partial draft as exceptions', () => {
  const invalidHeader = prepareGstr1Review({ ...draftOptions, supplierGstin: '', month: '2024-07', minimumHsnDigits: undefined });
  assert.equal(invalidHeader.draft, null);
  assert.equal(invalidHeader.problems.length, 3);
  const { draft } = prepareGstr1Review({ ...draftOptions, review: { a: {
    buyer: 'registered', recipientGstin: 'invalid', lines: { 0: { hsn: '1006', unit: 'EA' } },
  } } });
  assert.equal(draft.invoicesIncluded, 0);
  assert.equal(draft.invoicesReviewed, 1);
  assert.match(draft.exceptions[0].messages.join(' '), /state or union territory.*valid buyer GSTIN.*HSN\/SAC.*GST unit/);
  assert.deepEqual(draft.b2b, []);
  assert.deepEqual(draft.b2cs, []);
});

test('excludes unsupported supplies, invalid amounts and duplicate financial-year invoice numbers', () => {
  const invoices = [
    base,
    { ...base, id: 'earlier', date: '2024-12-31', number: 'sale-1' },
    { ...base, id: 'bad-amount', number: 'BAD', grandTotal: 123 },
    { ...base, id: 'zero', number: 'ZERO', items: [{ ...firstLine, taxRate: 0 }] },
    { ...base, id: 'export', number: 'EXPORT' },
    { ...base, id: 'invalid-date', number: 'DATE', date: '2025-02-30' },
  ];
  const { draft } = prepareGstr1Review({ ...draftOptions, transactions: invoices, review: {
    a: registered, 'bad-amount': registered, zero: registered, export: { placeOfSupply: 'outside-scope' }, 'invalid-date': registered,
  } });
  assert.equal(draft.invoicesIncluded, 0);
  const messages = Object.fromEntries(draft.exceptions.map(row => [row.invoiceId, row.messages.join(' ')]));
  assert.match(messages.a, /financial year/);
  assert.match(messages['bad-amount'], /reconcile/);
  assert.match(messages.zero, /regular taxable scope/);
  assert.match(messages.export, /outside/);
  assert.match(messages['invalid-date'], /date is invalid/);
});

test('matches the versioned draft schema after JSON round-trip, including in an empty month', () => {
  const result = prepareGstr1Review({ ...draftOptions, month: '2025-03' }).draft;
  assert.equal(result.invoicesReviewed, 0);
  assert.deepEqual(gstr1ReviewSchema.parse(JSON.parse(JSON.stringify(result))), result);
  assert.equal(gstr1ReviewSchema.safeParse({ ...result, draft: false }).success, false);
  assert.equal(gstr1ReviewSchema.safeParse({ ...result, gt: 1 }).success, false);
});
