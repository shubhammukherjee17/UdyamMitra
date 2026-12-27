import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const aliases = registerHooks({ resolve(name, context, next) {
  return next(name.startsWith('@/') ? new URL(`../${name.slice(2)}.ts`, import.meta.url).href : name, context);
} });
const { gstPortalPayload } = await import('../lib/gst/documents.ts');
const { prepareGstr1Review } = await import('../lib/reports/gstr1.ts');
const { reconcileGstr2b } = await import('../lib/gst/reconcile.ts');
const { filingCalendar } = await import('../lib/gst/calendar.ts');
aliases.deregister();

const supplier = { name: 'Supplier Traders', gstin: '27AAAAA0000A1Z2' };
const buyer = { name: 'Buyer Stores', gstin: '29BBBBB0000B1ZP' };
const line = { itemId: 'rice', name: 'Rice', quantity: 2, rate: 55, discount: 10, taxRate: 5, netAmount: 100, taxAmount: 5, totalAmount: 105 };
const invoice = { id: 'bill', type: 'sale_invoice', status: 'unpaid', date: '2026-11-30T00:00:00.000Z',
  number: 'INV-012', partyId: 'customer', grandTotal: 105, subTotal: 110, discountTotal: 10, taxAmountTotal: 5, items: [line] };
const input = { action: 'prepare', businessId: 'business', invoiceId: 'bill', kind: 'einvoice',
  seller: { street: '10 Main Road', city: 'Pune', pin: '411001' }, buyer: { street: '22 Example Street', city: 'Bengaluru', pin: '560001' },
  placeOfSupply: '29', lines: [{ hsn: '100630', service: false, unit: 'KGS' }] };
const today = '2026-12-05';

test('The same one-paisa local tax reconciles between invoice documents and the GSTR-1 review', () => {
  const localBuyer = { ...buyer, gstin: '27BBBBB0000B1ZT' };
  const bill = { ...invoice, subTotal: 0.05, discountTotal: 0, taxAmountTotal: 0.01, grandTotal: 0.06,
    items: [{ ...line, quantity: 1, rate: 0.05, discount: 0, netAmount: 0.05, taxRate: 18, taxAmount: 0.01, totalAmount: 0.06 }] };
  const draft = prepareGstr1Review({ supplierGstin: supplier.gstin, month: '2026-11', minimumHsnDigits: 6, transactions: [bill],
    review: { bill: { placeOfSupply: '27', buyer: 'registered', recipientGstin: localBuyer.gstin,
      lines: { 0: { hsn: '100630', unit: 'KGS' } } } } }).draft;
  const portal = gstPortalPayload({ ...input, placeOfSupply: '27' }, bill, supplier,
    localBuyer, today, ['product']);
  assert.equal(portal.ValDtls.CgstVal, draft.totals.cgst);
  assert.equal(portal.ValDtls.SgstVal, draft.totals.stateOrUnionTerritoryTax);
  assert.equal(portal.ValDtls.CgstVal + portal.ValDtls.SgstVal, 0.01);
});

test('IRP v1.1 regular registration payload agrees with notified document, item, and value fields', () => {
  const result = gstPortalPayload(input, invoice, supplier, buyer, today, ['product']);
  assert.equal(result.Version, '1.1');
  assert.deepEqual(result.TranDtls, { TaxSch: 'GST', SupTyp: 'B2B', RegRev: 'N', IgstOnIntra: 'N' });
  assert.deepEqual(result.DocDtls, { Typ: 'INV', No: 'INV-012', Dt: '30/11/2026' });
  assert.equal(result.BuyerDtls.Pos, '29');
  assert.deepEqual(result.ItemList[0], { SlNo: '1', IsServc: 'N', PrdDesc: 'Rice', HsnCd: '100630', Qty: 2, Unit: 'KGS',
    UnitPrice: 55, TotAmt: 110, Discount: 10, AssAmt: 100, GstRt: 5, IgstAmt: 5, CgstAmt: 0, SgstAmt: 0, TotItemVal: 105 });
  assert.deepEqual(result.ValDtls, { AssVal: 100, CgstVal: 0, SgstVal: 0, IgstVal: 5, TotInvVal: 105 });
  assert.equal(result.Irn, undefined);
  assert.throws(() => gstPortalPayload(input, { ...invoice, grandTotal: 500 }, supplier, buyer, today, []), /totals/);
  assert.throws(() => gstPortalPayload(input, { ...invoice, status: 'draft' }, supplier, buyer, today, []), /posted/);
});

test('NIC e-way bill v1.03 payload maps regular outward road goods and rejects an old invoice or service', () => {
  const request = { ...input, kind: 'eway', vehicle: 'MH12AA1234', distance: 840 };
  const result = gstPortalPayload(request, invoice, supplier, buyer, today, ['product']);
  assert.equal(result.docDate, '30/11/2026');
  assert.equal(result.transactionType, 1);
  assert.equal(result.totalValue, 100);
  assert.equal(result.totInvValue, 105);
  assert.equal(result.transDistance, '840');
  assert.deepEqual(result.itemList[0], { productName: 'Rice', hsnCode: 100630, quantity: 2, qtyUnit: 'KGS',
    taxableAmount: 100, cgstRate: 0, sgstRate: 0, igstRate: 5, cessRate: 0, cessNonadvol: 0 });
  assert.throws(() => gstPortalPayload(request, { ...invoice, date: '2025-12-01' }, supplier, buyer, today, []), /age limit/);
  assert.throws(() => gstPortalPayload({ ...request, lines: [{ hsn: '998311', unit: '', service: true }] }, invoice,
    supplier, buyer, today, ['service']), /goods only/);
});

test('GSTR-2B compares aggregate and line-level B2B amounts and surfaces eligibility, duplicate and unmatched records', () => {
  const party = { ...supplier, id: 'vendor', type: 'vendor' };
  const base = { ...invoice, type: 'purchase_invoice', partyId: party.id };
  const entry = { inum: 'INV-012', dt: '30-11-2026', txval: 100, igst: 5, itcavl: 'Y', rev: 'N', typ: 'R' };
  const payload = { gstin: buyer.gstin, fp: '112026', data: { docdata: { b2b: [{ ctin: supplier.gstin, inv: [
    entry, { ...entry, inum: 'duplicate' }, { ...entry, inum: 'duplicate' },
    { ...entry, inum: 'unavailable', itcavl: 'N', rsn: 'Review required' },
    { ...entry, inum: 'portal only' }, { ...entry, inum: 'mismatch', txval: undefined, items: [{ txval: 100, iamt: 4 }] },
  ] }], cdnr: [] } } };
  const report = reconcileGstr2b(payload, buyer.gstin, '2026-11', [base,
    { ...base, number: 'unavailable' }, { ...base, number: 'mismatch' }, { ...base, number: 'books only' },
    { ...base, number: 'bad supplier', partyId: 'walk-in' }], [party]);
  assert.deepEqual(Object.fromEntries(report.rows.map(row => [row.number, row.status])), {
    'INV-012': 'Matched amounts', duplicate: 'Duplicate key', unavailable: 'GST review required', 'portal only': 'GSTR-2B only',
    mismatch: 'Amount mismatch', 'books only': 'Books only',
  });
  assert.deepEqual(report.otherTables, ['cdnr']);
  assert.deepEqual(report.exceptions, ['bad supplier']);
  assert.throws(() => reconcileGstr2b(payload, supplier.gstin, '2026-11', [], []), /does not match/);
  assert.throws(() => reconcileGstr2b(payload, buyer.gstin, '2026-10', [], []), /does not match/);
});

test('standard GST filing calendar handles year rollover, QRMP groups and optional IFF', () => {
  assert.deepEqual(filingCalendar('2026-12', 'monthly', '').map(row => row.due), ['2027-01-11', '2027-01-20']);
  assert.deepEqual(filingCalendar('2026-12', 'qrmp', '27').map(row => row.due), ['2027-01-13', '2027-01-22']);
  assert.deepEqual(filingCalendar('2026-12', 'qrmp', '19').map(row => row.due), ['2027-01-13', '2027-01-24']);
  assert.deepEqual(filingCalendar('2026-10', 'qrmp', '38').map(row => [row.form, row.due]), [['IFF', '2026-11-13'], ['PMT-06', '2026-11-25']]);
  assert.deepEqual(filingCalendar('2026-10', 'qrmp', 'invalid'), []);
});
