import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { after, before, beforeEach, test } from 'node:test';
import { getFirestore } from 'firebase-admin/firestore';

const projectId = 'demo-udyammitra-auth-test';
assert.match(process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
process.env.FIREBASE_PROJECT_ID = projectId;
const resolver = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier.startsWith('@/') ? new URL(`../../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context);
  },
});
const { POST } = await import('../../app/api/sales/invoice/route.ts');
const { POST: overview } = await import('../../app/api/sales/overview/route.ts');
const { preparePurchases } = await import('../../lib/purchases/purchaseIndex.ts');
const { readSalesTotals, prepareSalesIndex } = await import('../../lib/sales/salesIndex.ts');
const { POST: POST_PAYMENT } = await import('../../app/api/sales/payment/route.ts');
const { POST: POST_QUOTATION } = await import('../../app/api/sales/quotation/route.ts');
const { POST: POST_RETURN } = await import('../../app/api/transactions/return/route.ts');
const { POST: POST_PURCHASE } = await import('../../app/api/purchases/bill/route.ts');
const { POST: purchaseOverview } = await import('../../app/api/purchases/overview/route.ts');
const { POST: supplierPayment } = await import('../../app/api/purchases/payment/route.ts');
const { POST: purchaseDraft } = await import('../../app/api/purchases/draft/route.ts');
const { POST: checkHealth } = await import('../../app/api/health/route.ts');
const { POST: financeRoute } = await import('../../app/api/finance/route.ts');
const { POST: expensesRoute } = await import('../../app/api/expenses/route.ts');
const { GET: scheduledHealth } = await import('../../app/api/health/cron/route.ts');
const { readPurchaseTotals } = await import('../../lib/purchases/purchaseIndex.ts');
const { purchaseCashPayments, salesCashReceipts } = await import('../../lib/sales/payment.ts');
const { buildPartyLedger, isPostedTransaction } = await import('../../lib/parties/ledger.ts');
const { invoiceBalanceDue } = await import('../../lib/sales/payment.ts');
const { buildFinancialReports } = await import('../../lib/reports/financial.ts');
const { createReportDataset } = await import('../../lib/reports/datasets.ts');
const { cashMovements } = await import('../../lib/transactions/cashFlow.ts');
const { prepareGstr1Review } = await import('../../lib/reports/gstr1.ts');
const { getFirebaseAdmin } = await import('../../lib/firebase/admin.ts');
const { deleteApp } = await import('firebase-admin/app');
const app = getFirebaseAdmin();
const db = getFirestore(app);
const tokens = {};
const uids = {};
let business, item, transactions, movements;

before(async () => {
  for (const user of ['owner', 'billing', 'viewer', 'outsider', 'revoked', 'buyer']) {
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=synthetic`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `sale-${user}@example.test`, password: 'Only-For-The-Auth-Emulator', returnSecureToken: true }),
    });
    assert.equal(response.status, 200);
    const { idToken, localId } = await response.json();
    tokens[user] = idToken;
    uids[user] = localId;
  }
});

beforeEach(async () => {
  business = db.collection('businesses').doc();
  item = business.collection('items').doc('rice');
  transactions = business.collection('transactions');
  movements = business.collection('stock_adjustments');
  const batch = db.batch();
  batch.set(business, { ownerId: uids.owner });
  for (const user of ['billing', 'viewer', 'revoked', 'buyer']) {
    batch.set(business.collection('members').doc(uids[user]), {
      status: user === 'revoked' ? 'revoked' : 'active',
      permissions: user === 'buyer'
        ? { purchases: 'edit', inventory: 'view' }
        : { sales: user === 'viewer' ? 'view' : 'edit', purchases: user === 'viewer' ? 'view' : 'none', inventory: 'view' },
    });
  }
  batch.set(item, {
    type: 'product', name: 'Rice', purchasePrice: 20, currentStock: 10,
    stockByGodown: [{ godownId: 'north', quantity: 8 }],
  });
  batch.set(business.collection('godowns').doc('north'), { name: 'North' });
  batch.set(business.collection('items').doc('delivery'), { type: 'service', name: 'Delivery', purchasePrice: 0 });
  batch.set(business.collection('parties').doc('sample'), { name: 'Sample Customer', type: 'customer' });
  batch.set(business.collection('parties').doc('supplier'), { name: 'Sample Supplier', type: 'vendor' });
  await batch.commit();
});
after(async () => { await deleteApp(app); resolver.deregister(); });

const line = (itemId, quantity, rate = 45.25, taxRate = 18, discount = 0) => ({ itemId, quantity, rate, taxRate, discount });
const input = (overrides = {}) => ({
  businessId: business.id, requestId: randomUUID(), partyId: 'sample', date: '2026-12-01',
  dueDate: '2026-12-02', number: 'INV-TEST', amountPaid: 0,
  items: [line('rice', 2.5, 45.25, 18, 3.05), line('rice', 1, 1.05, 18), line('delivery', 1, 10, 5)],
  ...overrides,
});
const post = (payload, actor = 'billing') => POST(new Request('http://localhost/api/sales/invoice', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${tokens[actor]}` } : {}) },
  body: JSON.stringify(payload),
}));
const postPayment = (invoiceId, amount, requestId = randomUUID(), actor = 'billing') =>
  POST_PAYMENT(new Request('http://localhost/api/sales/payment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${tokens[actor]}` } : {}) },
    body: JSON.stringify({ businessId: business.id, invoiceId, amount, requestId }),
  }));

async function seedInvoice(overrides = {}) {
  const ref = transactions.doc('payment-invoice');
  await ref.create({
    type: 'sale_invoice', number: 'PAYMENT-FIXTURE', date: '2026-11-30T00:00:00.000Z',
    partyId: 'sample', partyName: 'Sample Customer', grandTotal: 100.19, amountPaid: 0,
    status: 'unpaid', ...overrides,
  });
  return ref;
}

const linkedReceipts = (invoiceId) => transactions.where('linkedInvoiceId', '==', invoiceId).get();

const querySales = (fields = {}, actor = 'viewer') => overview(new Request('http://localhost/api/sales/overview', {
  method: 'POST', headers: actor ? { Authorization: 'Bearer ' + tokens[actor] } : {},
  body: JSON.stringify({ businessId: business.id, ...fields }),
}));

test('Old ready summaries repair missing paid amounts and voided receipts once without duplicate posting', async () => {
  const batch = db.batch();
  const totals = business.collection('_salesTotals');
  batch.set(totals.doc('progress'), { ready: true });
  batch.set(totals.doc('all-0'), { received: 20000 });
  for (let i = 0; i < 51; i++) {
    const id = 'repair-' + String(i).padStart(2, '0');
    const date = '2026-12-01';
    const status = i === 50 ? 'cancelled' : i === 0 ? 'paid' : 'draft';
    batch.set(transactions.doc(id), { type: 'sale_invoice', status, date, grandTotal: 1000,
      ...(i === 50 ? { amountPaid: 200 } : {}), number: id, partyName: 'Buyer' });
    batch.set(business.collection('_salesIndex').doc(id), { date, month: '2026-12', number: id,
      customer: 'buyer', sales: i === 0 ? 100000 : 0, received: i === 50 ? 20000 : 0, due: 0 });
  }
  await batch.commit();
  assert.equal((await querySales()).status, 202);
  for (let i = 0; i < 2; i++) assert.equal((await (await querySales()).json()).received, 1000);
  assert.equal((await transactions.doc('repair-00').get()).get('amountPaid'), undefined);
});

test('Sales index enforces view permission and reconciles legacy rows across resumable batches', async () => {
  for (const actor of [null, 'buyer', 'outsider', 'revoked']) {
    assert.equal((await querySales({}, actor)).status, actor ? 403 : 401);
  }
  assert.equal((await querySales({ term: '   ' })).status, 400);
  assert.equal((await querySales({ term: 'a', after: { date: '', id: 'other/id' } })).status, 400);
  const batch = db.batch();
  for (let i = 0; i < 51; i++) batch.create(transactions.doc('seed-' + i), {
    type: 'sale_invoice', number: 'Sample-' + i, partyName: 'भारत Company', status: 'unpaid',
    date: '2026-12-12', grandTotal: 1.23, amountPaid: 0,
  });
  batch.create(transactions.doc('excluded'), { type: 'purchase_invoice', partyName: 'भारत Company', grandTotal: 100 });
  await batch.commit();
  assert.equal((await querySales()).status, 202);
  assert.equal((await (await querySales()).json()).due, 62.73);
  const first = await (await querySales({ term: 'रत coM' })).json();
  const last = await (await querySales({ term: 'रत coM', after: first.next })).json();
  assert.equal(first.rows.length, 50);
  assert.equal(last.rows.length, 1);
  assert.equal(new Set([...first.rows, ...last.rows].map(row => row.id)).size, 51);
  assert.equal(last.next, undefined);
  assert.deepEqual((await (await querySales({ term: 'fake-company' })).json()).rows, []);
  const exact = { term: ' SAMPLE-1 ', exact: true, compact: true };
  assert.equal((await querySales(exact, 'outsider')).status, 403);
  const matched = (await (await querySales(exact)).json()).rows;
  assert.deepEqual(matched.map(row => row.id), ['seed-1']);
  assert.equal(matched[0].partyName, 'भारत Company');
  assert.equal((await (await querySales({ ...exact, term: 'sample-' })).json()).rows.length, 0);
  assert.equal((await (await querySales({ ...exact, exact: false })).json()).rows.length, 11);
  await business.collection('_salesIndex').doc('seed-1').update({ preview: null });
  assert.deepEqual((await (await querySales(exact)).json()).rows, matched);
});

for (const purchases of [false, true]) test((purchases ? 'purchase' : 'sales') + ' legacy search upgrades resume by ID and preserve order, amounts and exact search', async () => {
  const query = purchases ? (fields, actor) => requestPurchase(purchaseOverview, fields, actor) : querySales;
  const prepare = purchases ? preparePurchases : prepareSalesIndex;
  const marker = business.collection(purchases ? '_purchaseTotals' : '_salesTotals').doc('progress');
  const index = business.collection(purchases ? '_purchaseIndex' : '_salesIndex');
  const batch = db.batch();
  batch.set(marker, { version: 2, numbersReserved: true, ready: true });
  const follow = { outcome: 'promised', at: 1, version: 2, next: '2027-01-01' };
  for (let i = 0; i < 101; i++) {
    const id = 'old-' + String(i).padStart(3, '0');
    batch.set(index.doc(id), {
      number: id, customer: 'श्री.🛒 café', date: i < 51 ? '2026-10-01' : '2026-09-30',
      preview: { number: id }, terms: ['old'], follow, due: 1500, collect: 'keep',
    });
  }
  await batch.commit();
  const compact = { compact: true };
  assert.equal((await query({ ...compact, term: 'श्री' }, 'outsider')).status, 403);
  assert.equal((await (await query({ ...compact, term: 'old-099', exact: true })).json()).rows.length, 1);
  assert.equal((await marker.get()).get('searchAfter'), undefined);
  assert.equal(await db.runTransaction(tx => prepare(tx, business, true)), false);
  assert.equal((await marker.get()).get('searchAfter'), 'old-074');
  const found = [];
  let after;
  do {
    const page = await (await query({ ...compact, term: '.🛒 CAFE\u0301', after })).json();
    found.push(...page.rows.map(row => row.id));
    after = page.next;
  } while (after && found.length <= 101);
  assert.deepEqual(found, [...Array.from({ length: 51 }, (_, i) => 50 - i),
    ...Array.from({ length: 50 }, (_, i) => 100 - i)].map(i => 'old-' + String(i).padStart(3, '0')));
  for (const term of ['🛒', 'री', 'afé', 'श्री.', 'old-']) {
    assert.equal((await (await query({ ...compact, term })).json()).rows.length, 50);
  }
  const migrated = (await index.doc('old-100').get()).data();
  assert.equal(migrated.terms, undefined);
  assert.equal(migrated.due, 1500);
  assert.equal(migrated.collect, 'keep');
  assert.deepEqual(migrated.follow, follow);
  assert.equal((await marker.get()).get('searchReady'), true);
  assert.equal((await marker.get()).get('searchAfter'), undefined);
});

test('Sales totals and search follow invoice edits, month changes, payments and credits exactly once', async () => {
  const create = input({ date: '2026-11-30', items: [line('rice', 2, 50, 0)] });
  assert.equal((await post(create)).status, 200);
  assert.equal((await querySales()).status, 200);
  assert.equal((await readSalesTotals(business, '2026-11')).sales, 100);
  const edit = input({ invoiceId: create.requestId, revision: 1, number: 'Revised-251', items: [line('rice', 2, 55, 0)] });
  for (let i = 0; i < 2; i++) assert.equal((await post(edit)).status, 200);
  assert.equal((await readSalesTotals(business, '2026-11')).sales, 0);
  assert.equal((await (await querySales({ term: 'inv-test' })).json()).rows.length, 0);
  assert.equal((await (await querySales({ term: 'VISED-25' })).json()).rows.length, 1);
  const payment = randomUUID();
  const credit = returnPayload('sales', create.requestId, 1);
  for (let i = 0; i < 2; i++) {
    assert.equal((await postPayment(create.requestId, 20, payment)).status, 200);
    assert.equal((await sendReturn(credit, 'billing')).status, 200);
  }
  assert.deepEqual(await readSalesTotals(business, '2026-12'), { sales: 55, received: 20, due: 35 });
  const preview = (await (await querySales({ term: 'revised-251', exact: true, compact: true })).json()).rows[0];
  assert.equal(preview.amountPaid, 20);
  assert.equal(preview.items, undefined);
});

const postQuotation = (payload, actor = 'billing') => POST_QUOTATION(new Request('http://localhost/api/sales/quotation', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${tokens[actor]}` } : {}) },
  body: JSON.stringify({ businessId: business.id, ...payload }),
}));

test('an accepted quotation posts exactly one linked invoice under concurrent conversion and remains outside the ledger until then', async () => {
  const create = { action: 'create', requestId: randomUUID(), partyId: 'sample', date: '2026-12-01',
    number: 'QUO-TEST', items: [line('rice', 3, 100, 18, 10), line('delivery', 1, 20, 5)] };
  for (const [actor, status] of [[null, 401], ['viewer', 403], ['outsider', 403], ['buyer', 403]]) {
    assert.equal((await postQuotation(create, actor)).status, status);
  }
  const created = await postQuotation(create);
  assert.equal(created.status, 200, await created.clone().text());
  const { quotation } = await created.json();
  assert.equal(quotation.quotationStatus, 'draft');
  assert.equal(quotation.grandTotal, 363.2);
  assert.equal(isPostedTransaction(quotation), false);
  const customer = { id: 'sample', openingBalance: 0 };
  assert.equal(buildPartyLedger(customer, [quotation]).balance, 0);
  const quotationId = quotation.id;
  assert.equal((await (await postQuotation(create)).json()).quotation.id, quotationId);
  assert.equal((await postQuotation({ ...create, number: 'Changed retry' })).status, 409);

  const convert = { action: 'convert', quotationId, requestId: randomUUID(), date: '2026-12-02' };
  assert.equal((await postQuotation(convert)).status, 409);
  for (const action of ['accept', 'convert']) {
    const payload = action === 'accept' ? { action, quotationId } : convert;
    assert.equal((await postQuotation(payload, 'viewer')).status, 403);
    assert.equal((await postQuotation(payload, 'outsider')).status, 403);
  }
  const accepted = await postQuotation({ action: 'accept', quotationId });
  assert.equal(accepted.status, 200, await accepted.clone().text());
  const acceptedQuotation = (await accepted.json()).quotation;
  assert.equal(acceptedQuotation.quotationStatus, 'accepted');
  assert.equal(buildPartyLedger(customer, [acceptedQuotation]).balance, 0);
  assert.equal((await transactions.get()).size, 1);
  assert.equal((await item.get()).get('currentStock'), 10);
  assert.equal((await movements.get()).size, 0);

  await item.update({ currentStock: 2, stockByGodown: [{ godownId: 'north', quantity: 2 }] });
  assert.equal((await postQuotation(convert)).status, 409);
  assert.equal((await transactions.doc(quotationId).get()).get('quotationStatus'), 'accepted');
  assert.equal((await movements.get()).size, 0);
  await item.update({ currentStock: 10, stockByGodown: [{ godownId: 'north', quantity: 8 }] });
  const results = await Promise.all([convert, { ...convert, requestId: randomUUID() }].map(async (payload) => {
    const response = await postQuotation(payload);
    assert.equal(response.status, 200, await response.clone().text());
    return response.json();
  }));
  assert.deepEqual(results[0], results[1]);
  const { invoice, quotation: converted } = results[0];
  assert.equal(invoice.sourceQuotationId, quotationId);
  assert.match(invoice.number, /^Q-[A-Z0-9]{1,14}$/);
  assert.equal(invoice.grandTotal, quotation.grandTotal);
  assert.equal(invoice.status, 'unpaid');
  assert.equal(converted.convertedInvoiceId, invoice.id);
  assert.equal(converted.quotationStatus, 'converted');
  assert.equal(isPostedTransaction(converted), false);
  assert.equal(buildPartyLedger(customer, [invoice, converted]).balance, -363.2);
  assert.equal((await transactions.get()).size, 2);
  assert.equal((await item.get()).get('currentStock'), 7);
  assert.equal((await movements.get()).size, 2);
  assert.equal((await (await postQuotation(convert)).json()).invoice.id, invoice.id);
});

test('batch sales snapshot the variant and unit, consume only the selected stock, and reject expired batch dates', async () => {
  const { convertStockQuantity } = await import('../../lib/inventory/catalog.ts');
  const sameProduct = business.collection('items').doc('rice-second');
  await item.update({ variant: 'Premium', batchNumber: 'LOT-1', batchExpiry: '2026-12-02', unit: 'PCS',
    currentStock: 24, stockByGodown: [], alternateUnit: 'BOX', unitsPerAlternate: 12 });
  await sameProduct.set({ type: 'product', name: 'Rice', variant: 'Premium', batchNumber: 'LOT-2', unit: 'PCS', currentStock: 24 });
  const quantity = convertStockQuantity(1, 12);
  const rejected = await post(input({ date: '2026-12-03', dueDate: undefined, items: [line('rice', quantity)] }));
  assert.equal(rejected.status, 409);
  assert.match((await rejected.json()).error, /LOT-1 expired/);
  assert.equal((await transactions.get()).size, 0);
  assert.equal((await movements.get()).size, 0);
  const payload = input({ date: '2026-12-02', items: [line('rice', quantity, 10, 18)] });
  const saved = await post(payload);
  assert.equal(saved.status, 200, await saved.clone().text());
  const { invoice } = await saved.json();
  assert.deepEqual([invoice.items[0].name, invoice.items[0].unit, invoice.items[0].quantity, invoice.grandTotal],
    ['Rice · Premium · Batch LOT-1', 'PCS', 12, 141.6]);
  assert.equal((await post(payload)).status, 200);
  assert.equal((await item.get()).get('currentStock'), 12);
  assert.equal((await sameProduct.get()).get('currentStock'), 24);
});

test('billing editors can post a rounded taxed invoice with a discount and no service stock deduction', async () => {
  const payload = input({ amountPaid: 1 });
  const response = await post(payload);
  assert.equal(response.status, 200, await response.clone().text());
  const { invoice } = await response.json();
  assert.deepEqual(
    [invoice.subTotal, invoice.discountTotal, invoice.taxAmountTotal, invoice.grandTotal, invoice.amountPaid, invoice.status],
    [124.18, 3.05, 20.5, 141.63, 1, 'partially_paid'],
  );
  assert.deepEqual(invoice.items.map(({ taxAmount }) => taxAmount), [19.81, 0.19, 0.5]);
  assert.equal(invoice.partyName, 'Sample Customer');
  assert.equal(invoice.items[0].purchasePrice, 20);
  assert.equal((await item.get()).get('currentStock'), 6.5);
  assert.equal((await item.get()).get('stockByGodown')[0].quantity, 6.5);
  assert.equal((await business.collection('items').doc('delivery').get()).get('currentStock'), undefined);
  assert.equal((await movements.get()).size, 2);
  assert.equal((await transactions.doc(payload.requestId).get()).get('grandTotal'), 141.63);
});

test('anonymous, unrelated, revoked and view-only callers cannot post, and invalid invoices get no writes', async () => {
  for (const [actor, status] of [[null, 401], ['viewer', 403], ['outsider', 403], ['revoked', 403]]) {
    assert.equal((await post(input(), actor)).status, status);
  }
  for (const payload of [
    input({ items: [line('rice', 1, 10, 18, 11)] }), input({ amountPaid: 1000 }),
    input({ dueDate: '2026-11-30' }), input({ partyId: 'missing' }), input({ items: [line('missing', 1)] }),
  ]) assert.equal((await post(payload)).status, 400);
  assert.equal((await transactions.get()).size, 0);
  assert.equal((await item.get()).get('currentStock'), 10);
});

test('concurrent invoices cannot overdraw stock and replaying the winner never deducts twice', async () => {
  const requests = [input({ items: [line('rice', 6)] }), input({ number: 'OTHER', items: [line('rice', 6)] })];
  const statuses = await Promise.all(requests.map(async (payload) => (await post(payload)).status));
  assert.deepEqual([...statuses].sort(), [200, 409]);
  const winner = requests[statuses.indexOf(200)];
  assert.equal((await post(winner)).status, 200);
  assert.equal((await post({ ...winner, number: 'Changed retry' })).status, 409);
  assert.equal((await item.get()).get('currentStock'), 4);
  assert.equal((await transactions.get()).size, 1);
  assert.equal((await movements.get()).size, 2);
});

test('a rejected atomic write leaves the invoice and stock untouched and can retry with the same request', async () => {
  const payload = input();
  const conflict = movements.doc(payload.requestId + '-0');
  await conflict.create({ synthetic: true });
  assert.equal((await post(payload)).status, 503);
  assert.equal((await transactions.get()).size, 0);
  assert.equal((await item.get()).get('currentStock'), 10);
  assert.equal((await business.collection('_saleRequests').doc(payload.requestId).get()).exists, false);
  await conflict.delete();
  assert.equal((await post(payload)).status, 200);
  assert.equal((await transactions.get()).size, 1);
  assert.equal((await item.get()).get('currentStock'), 6.5);
});

test('editing unpaid invoices restores stock, rejects stale edits, and does not re-deduct legacy invoices', async () => {
  const create = input();
  assert.equal((await post(create)).status, 200);
  const edit = input({ invoiceId: create.requestId, revision: 1, items: [line('rice', 2), line('delivery', 1)] });
  assert.equal((await post(edit)).status, 200);
  assert.equal((await post(edit)).status, 200);
  assert.equal((await post({ ...edit, requestId: randomUUID() })).status, 409);
  assert.equal((await item.get()).get('currentStock'), 8);
  assert.equal((await item.get()).get('stockByGodown')[0].quantity, 8);
  assert.equal((await movements.get()).size, 3);
  await transactions.doc('legacy').create({ type: 'sale_invoice', status: 'unpaid', amountPaid: 0, items: [line('rice', 1)] });
  assert.equal((await post(input({ invoiceId: 'legacy', revision: 0, items: [line('rice', 2)] }))).status, 409);
  assert.equal((await post(input({ number: 'OLD', invoiceId: 'legacy', revision: 0, items: [line('rice', 1, 60)] }))).status, 200);
  assert.equal((await item.get()).get('currentStock'), 8);
});

test('initial collections post with the invoice, replay once, and leave later-period collections separate', async () => {
  const payload = input({ date: '2020-01-01', amountPaid: 1 });
  const first = await post(payload);
  assert.equal(first.status, 200, await first.clone().text());
  const { invoice, payment } = await first.json();
  assert.equal(payment.linkedInvoiceId, invoice.id);
  assert.equal(payment.paymentSource, 'at_invoice');
  assert.equal(payment.amountPaid, 1);
  assert.equal(payment.date, invoice.date);
  const later = await postPayment(invoice.id, 10);
  assert.equal(later.status, 200);
  const replay = await post(payload);
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).payment.id, payment.id);
  const records = (await transactions.get()).docs.map((doc) => ({ ...doc.data(), id: doc.id }));
  assert.equal((await linkedReceipts(invoice.id)).size, 2);
  assert.equal(salesCashReceipts(records, records), 11);
  assert.equal(salesCashReceipts(records.filter(row => row.date.startsWith('2020-01-01')), records), 1);
  const unlinkedOpening = { id: 'old', type: 'sale_invoice', amountPaid: 25 };
  assert.equal(salesCashReceipts([unlinkedOpening], [...records, unlinkedOpening]), 25);
});

test('partial and final collections update exact paise balances and preserve legacy paid amounts', async () => {
  const invoice = await seedInvoice({ amountPaid: 10.1, status: 'partially_paid' });
  const partial = await postPayment(invoice.id, 20.08);
  assert.equal(partial.status, 200);
  let saved = (await invoice.get()).data();
  assert.deepEqual([saved.amountPaid, saved.status], [30.18, 'partially_paid']);
  const finalId = randomUUID();
  const final = await postPayment(invoice.id, 70.01, finalId);
  assert.equal(final.status, 200);
  assert.equal((await postPayment(invoice.id, 70.01, finalId)).status, 200);
  assert.equal((await postPayment(invoice.id, 70)).status, 409);
  assert.equal((await postPayment(invoice.id, 70, finalId)).status, 409);
  saved = (await invoice.get()).data();
  assert.deepEqual([saved.amountPaid, saved.status, saved.saleRevision], [100.19, 'paid', 2]);
  assert.equal((await linkedReceipts(invoice.id)).size, 2);
});

test('overpayments, invalid amounts, and callers without sales edit access produce no receipt', async () => {
  const invoice = await seedInvoice();
  for (const [actor, status] of [[null, 401], ['viewer', 403], ['outsider', 403], ['revoked', 403]]) {
    assert.equal((await postPayment(invoice.id, 1, randomUUID(), actor)).status, status);
  }
  for (const amount of [0, -0.01, 0.001, 1e-13]) assert.equal((await postPayment(invoice.id, amount)).status, 400);
  assert.equal((await postPayment(invoice.id, 100.2)).status, 409);
  await invoice.update({ status: 'cancelled' });
  assert.equal((await postPayment(invoice.id, 1)).status, 409);
  assert.equal((await linkedReceipts(invoice.id)).size, 0);
  assert.equal((await invoice.get()).get('amountPaid'), 0);
});

test('concurrent collections use the latest balance and concurrent replays apply a payment only once', async () => {
  const invoice = await seedInvoice();
  const initial = randomUUID();
  const responses = await Promise.all([
    postPayment(invoice.id, 0.19, initial), postPayment(invoice.id, 0.19, initial),
  ]);
  assert.deepEqual(responses.map(({ status }) => status), [200, 200]);
  assert.equal((await invoice.get()).get('amountPaid'), 0.19);
  const accepted = await Promise.all([postPayment(invoice.id, 10), postPayment(invoice.id, 15)]);
  assert.deepEqual(accepted.map(({ status }) => status), [200, 200]);
  const competing = await Promise.all([postPayment(invoice.id, 60), postPayment(invoice.id, 60)]);
  assert.deepEqual(competing.map(({ status }) => status).sort(), [200, 409]);
  const snapshot = await invoice.get();
  assert.deepEqual([snapshot.get('amountPaid'), snapshot.get('saleRevision')], [85.19, 4]);
  assert.equal((await linkedReceipts(invoice.id)).size, 4);
});

test('a write failure rolls back initial stock and invoice writes, and an unsuccessful later collection can retry', async () => {
  const payload = input({ amountPaid: 1 });
  const collision = transactions.doc('pay-' + payload.requestId);
  await collision.create({ synthetic: true });
  assert.equal((await post(payload)).status, 503);
  assert.equal((await transactions.doc(payload.requestId).get()).exists, false);
  assert.equal((await item.get()).get('currentStock'), 10);
  assert.equal((await movements.get()).size, 0);
  await collision.delete();
  assert.equal((await post(payload)).status, 200);
  assert.equal((await linkedReceipts(payload.requestId)).size, 1);

  const invoice = await seedInvoice();
  const requestId = randomUUID();
  const { FieldValue } = await import('firebase-admin/firestore');
  await invoice.update({ partyName: FieldValue.delete() });
  assert.equal((await postPayment(invoice.id, 1, requestId)).status, 503);
  assert.equal((await invoice.get()).get('amountPaid'), 0);
  assert.equal((await linkedReceipts(invoice.id)).size, 0);
  await invoice.update({ partyName: 'Recovered customer' });
  assert.equal((await postPayment(invoice.id, 1, requestId)).status, 200);
  assert.equal((await invoice.get()).get('amountPaid'), 1);
  assert.equal((await linkedReceipts(invoice.id)).size, 1);
});

test('customer credit uses posted invoices and collections instead of the stale stored balance', async () => {
  await business.collection('parties').doc('sample').update({ openingBalance: -10, currentBalance: -9999, creditLimit: 75 });
  const first = input({ items: [line('rice', 1, 60, 0)] });
  assert.equal((await post(first)).status, 200);
  const next = input({ number: 'NEXT', items: [line('rice', 1, 10, 0)] });
  const denied = await post(next);
  assert.equal(denied.status, 409);
  assert.match((await denied.json()).error, /credit limit/);
  assert.equal((await postPayment(first.requestId, 25)).status, 200);
  assert.equal((await post(next)).status, 200);
});

test('competing invoices cannot both consume the same customer credit', async () => {
  await business.collection('parties').doc('sample').update({ openingBalance: -10, creditLimit: 75 });
  const operations = [input({ items: [line('rice', 1, 45, 0)] }), input({ number: 'OTHER', items: [line('rice', 1, 45, 0)] })];
  const responses = await Promise.all(operations.map((operation) => post(operation)));
  assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 409]);
  assert.equal((await item.get()).get('currentStock'), 9);
});

const purchase = (overrides = {}) => ({
  businessId: business.id, requestId: randomUUID(), partyId: 'supplier',
  date: '2026-12-01', number: 'BILL-QA', amountPaid: 0,
  items: [line('rice', 2.5, 20), line('rice', 1, 20, 18, 2), line('delivery', 1, 10, 5)],
  ...overrides,
});
const postPurchase = (payload, actor = 'buyer') => POST_PURCHASE(new Request('http://localhost/api/purchases/bill', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${tokens[actor]}` } : {}) },
  body: JSON.stringify(payload),
}));

const requestPurchase = (handler, fields, actor = 'buyer') => handler(new Request('http://localhost/api/purchases', {
  method: 'POST', headers: actor ? { Authorization: 'Bearer ' + tokens[actor] } : {},
  body: JSON.stringify({ businessId: business.id, ...fields }),
}));

test('Purchase migration resumes, separates same-name suppliers and excludes drafts, sales and cancellations', async () => {
  for (const actor of [null, 'billing', 'revoked', 'outsider']) {
    assert.equal((await requestPurchase(purchaseOverview, {}, actor)).status, actor ? 403 : 401);
  }
  const batch = db.batch();
  for (let i = 0; i < 53; i++) batch.set(transactions.doc('seed-' + i), {
    type: 'purchase_invoice', status: i === 51 ? 'draft' : i === 52 ? 'cancelled' : 'unpaid',
    number: 'BILL-' + i, partyName: 'भारत Supplies', partyId: 'id' + (i % 2),
    date: '2026-12-01', grandTotal: 12, taxAmountTotal: 2, amountPaid: 0,
  });
  batch.set(transactions.doc('sale'), { type: 'sale_invoice', grandTotal: 100 });
  await batch.commit();
  assert.equal((await requestPurchase(purchaseOverview, {}, 'viewer')).status, 202);
  const summary = await (await requestPurchase(purchaseOverview, {}, 'viewer')).json();
  assert.equal(summary.due, 612);
  assert.equal(summary.tax, 102);
  assert.deepEqual(summary.vendors.map(row => row.amount), [312, 300]);
  const term = 'रत sUpp';
  const first = await (await requestPurchase(purchaseOverview, { term })).json();
  const last = await (await requestPurchase(purchaseOverview, { term, after: first.next })).json();
  assert.equal(first.rows.length, 50);
  assert.equal(last.rows.length, 3);
  assert.equal(new Set([...first.rows, ...last.rows].map(row => row.id)).size, 53);
  const exact = { term: 'bill-51', exact: true, compact: true };
  const result = await (await requestPurchase(purchaseOverview, exact)).json();
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].status, 'draft');
  assert.equal(result.rows[0].number, 'BILL-51');
});

test('Supplier payment retries, concurrent payments, edits, tax and debit notes reconcile', async () => {
  const create = purchase({ items: [line('rice', 2, 50, 0)], date: '2026-11-30' });
  assert.equal((await postPurchase(create)).status, 200);
  const invoiceId = create.requestId;
  const edit = purchase({ billId: invoiceId, revision: 1, items: [line('rice', 2, 50, 18)], number: 'REVISED-323' });
  assert.equal((await postPurchase(edit)).status, 200);
  assert.equal((await readPurchaseTotals(business, '2026-11')).net, 0);
  assert.equal((await (await requestPurchase(purchaseOverview, { term: 'bill-qa' })).json()).rows.length, 0);
  const payment = { invoiceId, requestId: randomUUID(), amount: 20.15 };
  for (const actor of [null, 'billing', 'revoked', 'outsider', 'viewer']) {
    assert.equal((await requestPurchase(supplierPayment, payment, actor)).status, actor ? 403 : 401);
  }
  for (let i = 0; i < 2; i++) assert.equal((await requestPurchase(supplierPayment, payment)).status, 200);
  assert.equal((await linkedReceipts(invoiceId)).size, 1);
  const credit = returnPayload('purchases', invoiceId, 1);
  for (let i = 0; i < 2; i++) assert.equal((await sendReturn(credit, 'buyer')).status, 200);
  const totals = await readPurchaseTotals(business, '2026-12');
  assert.equal(totals.net, 59);
  assert.equal(totals.tax, 9);
  assert.equal(totals.due, 38.85);
  assert.equal(totals.vendors[0].amount, 38.85);
  const results = await Promise.all([1, 2].map(() => requestPurchase(supplierPayment, { invoiceId, requestId: randomUUID(), amount: 38.85 })));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.deepEqual((await readPurchaseTotals(business, '2026-12')).vendors, []);
  assert.equal((await linkedReceipts(invoiceId)).size, 2);
});

test('Scanned drafts are searchable after migration but cannot accrue payments', async () => {
  await requestPurchase(purchaseOverview, {});
  const input = { requestId: randomUUID(), partyId: 'supplier',
    receipt: { number: 'SCAN-25', vendorName: 'Test', items: [{ name: 'Rice', quantity: 1, rate: 55 }] } };
  const draft = await (await requestPurchase(purchaseDraft, input)).json();
  const result = await (await requestPurchase(purchaseOverview, { term: 'can-2' })).json();
  assert.equal(result.rows[0].id, draft.invoice.id);
  assert.equal((await requestPurchase(supplierPayment, { invoiceId: draft.invoice.id, requestId: randomUUID(), amount: 5 })).status, 409);
  assert.equal((await readPurchaseTotals(business, '2026-12')).due, 0);
});

test('Concurrent number collisions post once and a corrected number releases the old reservation', async () => {
  const make = number => input({ number, items: [line('rice', 1)] });
  const requests = [make('A-025'), make(' a-025 ')];
  const results = await Promise.all(requests.map(payload => post(payload)));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const winner = requests[results.findIndex(r => r.status === 200)];
  assert.equal((await post(winner)).status, 200);
  assert.equal((await item.get()).get('currentStock'), 9);
  assert.equal((await business.collection('business_audit').get()).size, 1);
  assert.equal((await post({ ...make('B-025'), invoiceId: winner.requestId, revision: 1 })).status, 200);
  assert.equal((await post(make('A-025'))).status, 200);
  assert.equal((await post({ ...make('A-025'), date: '2027-04-01', dueDate: undefined })).status, 200);
  assert.equal((await post({ ...make('a-025'), date: '2027-03-31', dueDate: undefined })).status, 409);
});

test('already indexed workspaces keep serving totals during number migration and preserve historical collisions', async () => {
  const batch = db.batch();
  const progress = business.collection('_salesTotals').doc('progress');
  batch.set(progress, { version: 2, ready: true });
  for (let i = 0; i < 51; i++) {
    const number = i === 0 || i === 50 ? 'Repeated' : 'Old-' + i;
    const id = String(i).padStart(2, '0');
    batch.create(transactions.doc(id), { number, type: 'sale_invoice', status: 'unpaid', date: '2026-12-01', grandTotal: 10 });
    batch.create(business.collection('_salesIndex').doc(id), { number: number.toLowerCase(), date: '2026-12-01' });
  }
  await batch.commit();
  assert.equal((await querySales()).status, 200);
  assert.equal((await progress.get()).get('after'), '49');
  assert.equal((await post(input({ number: 'REPEATED' }))).status, 409);
  assert.equal((await querySales()).status, 200);
  assert.equal((await progress.get()).get('numbersReserved'), true);
  assert.equal((await post(input({ number: 'Repeated' }))).status, 409);
  assert.equal((await post(input({ number: 'old-13' }))).status, 409);
  assert.equal((await post(input({ number: 'unused' }))).status, 200);
  assert.equal((await transactions.count().get()).data().count, 52);
});

test('Legacy numbers remain protected before and after indexing, scoped to the supplier', async () => {
  await transactions.doc('old').set({ type:'purchase_invoice', status:'unpaid', number:'MiXeD', date:'2026-08-03',
    partyId:'supplier', partyName:'Sample Supplier', grandTotal:100, amountPaid:0, items:[] });
  const bill = purchase({ number: 'mixed', items: [line('rice', 1)] });
  assert.equal((await postPurchase(bill)).status, 409);
  assert.equal((await requestPurchase(purchaseOverview, {})).status, 200);
  assert.equal((await postPurchase(bill)).status, 409);
  await business.collection('parties').doc('second').set({ type:'vendor', name:'Sample Supplier' });
  assert.equal((await postPurchase({ ...bill, partyId:'second' })).status, 200);
  assert.equal((await postPurchase({ ...bill, partyId:'second', requestId:randomUUID() })).status, 409);
});

test('Draft payments fail, stale partial payments fail and exact retries remain idempotent', async () => {
  const ref = await seedInvoice({ status: 'draft' });
  assert.equal((await postPayment(ref.id, 10)).status, 409);
  await ref.update({ status: 'unpaid' });
  const attempt = requestId => requestPurchase(POST_PAYMENT, { requestId, invoiceId: ref.id, amount: 10, revision: 0 }, 'billing');
  const ids = [randomUUID(), randomUUID()];
  const results = await Promise.all(ids.map(attempt));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal((await attempt(ids[results.findIndex(r => r.status === 200)])).status, 200);
  assert.equal((await ref.get()).get('amountPaid'), 10);
  assert.equal((await linkedReceipts(ref.id)).size, 1);
  assert.equal((await business.collection('business_audit').get()).size, 1);
});

const returnPayload = (side, sourceId, quantity) => ({
  side, sourceId, businessId: business.id, requestId: randomUUID(), date: '2026-12-02',
  lines: [{ index: 0, quantity }],
});

const sendReturn = (payload, actor) => POST_RETURN(new Request('http://localhost/api/transactions/return', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${tokens[actor]}` } : {}) },
  body: JSON.stringify(payload),
}));

function verifyReturnReports(rows, partyId) {
  const available = { sales: true, purchases: true, expenses: true, inventory: true, banking: true, parties: true };
  const party = { id: partyId, name: partyId, openingBalance: 0 };
  const reportInput = { transactions: rows, expenses: [], items: [], accounts: [], parties: [party], movements: cashMovements(rows), availability: available };
  const filters = { start: '2026-12-01', end: '2026-12-02', partyId: 'all', itemId: 'rice' };
  const asOf = buildFinancialReports(reportInput, filters, filters.end, partyId);
  const prior = buildFinancialReports(reportInput, { ...filters, end: '2026-12-01' }, '2026-12-01', partyId);
  return { asOf, prior, dayBook: createReportDataset('day_book', asOf, filters, filters.end, available, {}).rows };
}

const health = (action, actor = 'owner') => requestPurchase(checkHealth, { action }, actor);
const finance = (fields, actor = 'owner') => requestPurchase(financeRoute, fields, actor);
const decision = (fields) => ({ requestId: randomUUID(), reason: 'Owner verified the correction', ...fields });
const correction = eventId => decision({ action: 'correct', eventId });
const eventFor = async action => (await (await finance({ action: 'list' })).json()).rows.find(row => row.action === action);

test('finance history and locks are owner-only, reject stale reopen and protect both dates', async () => {
  const sale = input();
  assert.equal((await post(sale)).status, 200);
  const lock = decision({ action: 'period', through: '2026-12-02', revision: 0 });
  for (const actor of [null, 'billing', 'buyer', 'revoked', 'outsider']) {
    for (const body of [lock, { action: 'list' }]) assert.equal((await finance(body, actor)).status, actor ? 403 : 401);
  }
  assert.equal((await finance(lock)).status, 200);
  assert.equal((await finance(lock)).status, 200);
  assert.equal((await post(sale)).status, 200);
  assert.equal((await post(input({ number: 'NEW' }))).status, 409);
  assert.equal((await postPurchase(purchase())).status, 409);
  assert.equal((await post(input({ invoiceId: sale.requestId, revision: 1, date: '2026-12-04', dueDate: undefined }))).status, 409);
  assert.equal((await sendReturn(returnPayload('sales', sale.requestId, 1), 'billing')).status, 409);
  assert.equal((await finance(decision({ action: 'period', through: null, revision: 0 }))).status, 409);
  assert.equal((await finance(decision({ action: 'period', through: null, revision: 1 }))).status, 200);
  assert.equal((await postPurchase(purchase())).status, 200);
});

test('finance recovery revalidates both invoice types, adjusts stock and prevents duplicate restores', async () => {
  for (const buy of [false, true]) {
    const make = buy ? purchase : input, save = buy ? postPurchase : post;
    const original = make({ items: [line('rice', 1)] });
    assert.equal((await save(original)).status, 200);
    const expected = (await item.get()).get('currentStock');
    const edit = make({ [buy ? 'billId' : 'invoiceId']: original.requestId, revision: 1, items: [line('rice', 2)] });
    assert.equal((await save(edit)).status, 200);
    const event = await eventFor(buy ? 'Updated bill' : 'Edited sale');
    const detail = await (await finance({ action: 'detail', eventId: event.id })).json();
    assert.equal(detail.before.items[0].quantity, 1);
    assert.equal(detail.after.items[0].quantity, 2);
    const fix = correction(event.id);
    assert.equal((await finance(fix, 'billing')).status, 403);
    const result = await finance(fix);
    assert.equal(result.status, 200, await result.clone().text());
    assert.equal((await finance(fix)).status, 200);
    assert.equal((await finance(correction(event.id))).status, 409);
    assert.equal((await item.get()).get('currentStock'), expected);
    assert.equal((await transactions.doc(original.requestId).get()).get('items')[0].quantity, 1);
  }
});

test('finance payment reversal and reinstatement protect bank matches, balances, replay and stale revisions', async () => {
  for (const buy of [false, true]) {
    const row = buy ? purchase() : input();
    assert.equal((await (buy ? postPurchase : post)(row)).status, 200);
    const requestId = randomUUID(), invoiceId = row.requestId;
    const pay = () => buy ? requestPurchase(supplierPayment, { requestId, invoiceId, amount: 10 }) : postPayment(invoiceId, 10, requestId);
    assert.equal((await pay()).status, 200);
    const event = await eventFor(buy ? 'Supplier payment' : 'Customer payment');
    const match = business.collection('_bankMatches').doc('payment-pay-' + requestId);
    await match.create({ matched: true });
    const fix = correction(event.id);
    assert.equal((await finance(fix)).status, 409);
    await match.delete();
    const res = await finance(fix);
    assert.equal(res.status, 200, await res.clone().text());
    assert.equal((await finance(fix)).status, 200);
    assert.equal((await pay()).status, 200);
    assert.equal((await transactions.doc(invoiceId).get()).get('amountPaid'), 0);
    assert.equal((await transactions.doc('pay-' + requestId).get()).get('status'), 'cancelled');
    const reverse = (await business.collection('_financialHistory').where('source', '==', event.id).get()).docs[0];
    assert.equal((await finance(correction(reverse.id))).status, 200);
    assert.equal((await transactions.doc(invoiceId).get()).get('amountPaid'), 10);
    assert.equal((await transactions.doc('pay-' + requestId).get()).get('status'), 'paid');
    const reinstate = (await business.collection('_financialHistory').where('source', '==', reverse.id).get()).docs[0];
    assert.equal((await (buy ? requestPurchase(supplierPayment, { requestId: randomUUID(), invoiceId, amount: 1 }) : postPayment(invoiceId, 1))).status, 200);
    assert.equal((await finance(correction(reinstate.id))).status, 409);
  }
});

test('finance recovery recreates an ordinary expense once and refuses a closed date', async () => {
  await business.collection('expenseCategories').doc('rent').set({ name: 'Rent' });
  const expense = fields => requestPurchase(expensesRoute, fields, 'owner');
  const requestId = randomUUID();
  assert.equal((await expense({ action: 'record', requestId, categoryId: 'rent', notes: 'Store', date: '2026-12-01', paymentMethod: 'cash', amount: 52 })).status, 200);
  assert.equal((await expense({ action: 'remove', expenseIds: [requestId] })).status, 200);
  const event = await eventFor('Removed expense');
  assert.equal((await finance(decision({ action: 'period', through: '2026-12-01', revision: 0 }))).status, 200);
  assert.equal((await finance(correction(event.id))).status, 409);
  assert.equal((await finance(decision({ action: 'period', through: null, revision: 1 }))).status, 200);
  assert.equal((await finance(correction(event.id))).status, 200);
  assert.equal((await finance(correction(event.id))).status, 409);
  assert.equal((await business.collection('expenses').get()).size, 1);
});

test('finance resolution follows one specific snapshot and leaves the underlying issue visible', async () => {
  await item.update({ openingStock: 12 });
  const { report } = await (await health('run')).json();
  const review = decision({ action: 'review', asOf: report.asOf, index: 0, previous: null, resolved: true });
  assert.equal((await finance(review)).status, 200);
  const state = await (await health('status')).json();
  assert.equal(state.reviews[0].resolved, true);
  assert.equal(state.report.total, 1);
  assert.equal((await finance({ ...review, requestId: randomUUID() })).status, 409);
  assert.equal((await finance({ ...review, requestId: randomUUID(), previous: review.requestId, resolved: false })).status, 200);
  await health('run');
  assert.equal((await finance({ ...review, requestId: randomUUID() })).status, 409);
});

test('health checks are owner-only, reconcile actual postings and detect drift without modifying them', async () => {
  for (const actor of [null, 'viewer', 'buyer', 'billing', 'outsider', 'revoked']) {
    assert.equal((await health('run', actor)).status, actor ? 403 : 401);
  }
  assert.equal((await health('invalid')).status, 400);
  await item.update({ openingStock: 10 });
  const sale = input({ amountPaid: 10 });
  assert.equal((await post(sale)).status, 200);
  assert.equal((await postPayment(sale.requestId, 1)).status, 200);
  assert.equal((await sendReturn(returnPayload('sales', sale.requestId, 1), 'billing')).status, 200);
  assert.equal((await postPurchase(purchase({ amountPaid: 20 }))).status, 200);
  for (const overviewRoute of [overview, purchaseOverview]) {
    assert.equal((await requestPurchase(overviewRoute, {}, 'owner')).status, 200);
  }
  const result = await health('run');
  assert.equal(result.status, 200, await result.clone().text());
  const { report } = await result.json();
  assert.equal(report.salesReady && report.purchasesReady, true);
  assert.deepEqual(report.issues, []);
  assert.equal(report.transactions, 6);
  assert.equal(report.receivable, report.sales - 1100);
  assert.equal(report.payable, report.purchases - 2000);
  await transactions.doc(sale.requestId).update({ amountPaid: 9, returnedTotal: 0, grandTotal: 500 });
  await item.update({ currentStock: 1 });
  await business.collection('_supplierDues').doc('extra').set({ due: 99 });
  await transactions.doc('orphan').set({ type: 'payment_in', number: 'ORPHAN', grandTotal: 5,
    date: '2026-12-01', linkedInvoiceId: 'missing', partyId: 'unknown', status: 'paid' });
  const bad = (await (await health('run')).json()).report;
  for (const area of ['Inventory','Parties','Payments','Returns','Sales','Reports']) assert.ok(bad.counts[area], area);
  assert.deepEqual((await (await health('status')).json()).report, bad);
  assert.equal((await item.get()).get('currentStock'), 1);
  assert.equal((await transactions.doc(sale.requestId).get()).get('grandTotal'), 500);
});

test('health monitor paginates, limits examples, protects leases and runs enabled jobs once', async () => {
  const old = process.env.CRON_SECRET;
  process.env.CRON_SECRET = randomUUID();
  const cron = token => scheduledHealth(new Request('http://localhost/api/health/cron', {
    headers: { Authorization: 'Bearer ' + token },
  }));
  try {
    assert.equal((await cron('invalid')).status, 401);
    assert.equal((await health('enable', 'viewer')).status, 403);
    assert.equal((await (await health('enable')).json()).enabled, true);
    const batch = db.batch();
    for (let i = 0; i < 252; i++) batch.create(transactions.doc('old-' + i), {
      type: 'sale_invoice', partyId: 'sample', number: 'Dup', date: '2026-12-01', grandTotal: 1, status: 'paid', items: [],
    });
    await batch.commit();
    assert.equal((await (await cron(process.env.CRON_SECRET)).json()).completed, 1);
    assert.equal((await (await cron(process.env.CRON_SECRET)).json()).completed, 0);
    const { report } = await (await health('status')).json();
    assert.equal(report.transactions, 252);
    assert.equal(report.total, 251);
    assert.equal(report.issues.length, 100);
    assert.equal(report.receivable, 0);
    assert.equal(report.salesReady, false);
    assert.equal((await (await health('disable')).json()).enabled, false);
    await business.collection('_health').doc('latest').update({ lease: 'busy', until: Date.now() + 60000 });
    assert.equal((await health('run')).status, 409);
    await business.collection('_health').doc('latest').update({ until: 0 });
    assert.equal((await (await health('status')).json()).failed, true);
  } finally {
    if (old === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = old;
  }
});

test('health queue continues past a busy workspace and preserves the last snapshot on failure', async () => {
  const { runHealthQueue } = await import('../../lib/health/monitor.ts');
  const { report } = await (await health('run')).json();
  const batch = db.batch();
  const queue = db.collection('_financialHealthQueue');
  for (let i = 0; i < 5; i++) {
    const workspace = db.collection('businesses').doc();
    batch.create(workspace, { ownerId: uids.owner });
    if (i === 0) batch.create(workspace.collection('_health').doc('latest'), { until: Date.now() + 60000, lease: 'test' });
    batch.create(queue.doc(workspace.id), { owner: uids.owner, due: i });
  }
  batch.create(queue.doc(business.id), { owner: uids.owner, due: 5 });
  // Two individually valid amounts overflow the safe integer range together.
  for (const id of ['a','b']) batch.create(transactions.doc(id), {
    type: 'sale_invoice', number: id, partyId: 'sample', date: '2026-12-01', grandTotal: 50000000000000, status: 'unpaid',
  });
  await batch.commit();
  assert.deepEqual(await runHealthQueue(db), { completed: 4, skipped: 1, failed: 1 });
  const state = await (await health('status')).json();
  assert.equal(state.failed, true);
  assert.deepEqual(state.report, report);
});

test('partial and full sales returns restore posted godown stock and reverse original money without rounding drift', async () => {
  await item.update({ purchasePrice: 0.008 });
  const payload = input({ items: [line('rice', 3, 0.05, 18, 0.01)] });
  const sale = await post(payload);
  assert.equal(sale.status, 200, await sale.clone().text());
  const { invoice } = await sale.json();
  assert.equal(invoice.grandTotal, 0.17);
  assert.equal((await item.get()).get('currentStock'), 7);
  assert.equal((await item.get()).get('stockByGodown')[0].quantity, 7);
  const first = returnPayload('sales', invoice.id, 1);
  first.revision = invoice.saleRevision;
  for (const [actor, status] of [[null, 401], ['viewer', 403], ['buyer', 403], ['outsider', 403]]) {
    assert.equal((await sendReturn(first, actor)).status, status);
  }
  const partial = await sendReturn(first, 'billing');
  assert.equal(partial.status, 200, await partial.clone().text());
  const initial = await partial.json();
  assert.equal(initial.note.type, 'sales_credit_note');
  assert.equal(initial.note.returnOfId, invoice.id);
  assert.equal(initial.note.grandTotal, 0.06);
  assert.equal(initial.note.items[0].returnedCost, 0.01);
  assert.equal(invoiceBalanceDue(initial.invoice), 0.11);
  assert.equal((await item.get()).get('stockByGodown')[0].quantity, 8);
  assert.equal((await (await sendReturn(first, 'billing')).json()).note.id, initial.note.id);
  assert.equal((await sendReturn({ ...first, requestId: randomUUID() }, 'billing')).status, 409);
  assert.equal((await sendReturn({ ...first, lines: [{ index: 0, quantity: 2 }] }, 'billing')).status, 409);
  assert.equal((await postPayment(invoice.id, 0.12)).status, 409);
  assert.equal((await post(input({ invoiceId: invoice.id, revision: initial.invoice.saleRevision }), 'billing')).status, 409);

  const attempts = await Promise.all([1, 2].map(() => sendReturn(returnPayload('sales', invoice.id, 2), 'billing')));
  assert.deepEqual(attempts.map(response => response.status).sort(), [200, 409]);
  const complete = await attempts.find(response => response.ok).json();
  assert.equal(complete.note.grandTotal, 0.11);
  assert.equal(complete.note.items[0].returnedCost, 0.01);
  assert.equal(complete.invoice.returnedTotal, 0.17);
  assert.equal(invoiceBalanceDue(complete.invoice), 0);
  assert.equal((await item.get()).get('currentStock'), 10);
  assert.equal((await item.get()).get('stockByGodown')[0].quantity, 8);

  const rows = (await transactions.get()).docs.map(doc => ({ id: doc.id, ...doc.data() }));
  const { asOf, prior, dayBook } = verifyReturnReports(rows, 'sample');
  assert.equal(asOf.balance.receivable, 0);
  assert.equal(asOf.taxableSales, 0);
  assert.equal(asOf.outputGST, 0);
  assert.equal(asOf.pnl.cogs, 0);
  assert.equal(prior.balance.receivable, 0.17);
  assert.equal(prior.outputGST, 0.03);
  assert.equal(prior.pnl.cogs, 0.02);
  assert.deepEqual(dayBook.filter(row => row[1] === 'sales credit note').map(row => row[4]).sort(), [-0.06, -0.11].sort());
  assert.deepEqual(cashMovements(rows), []);
  assert.match(prepareGstr1Review({ supplierGstin: '', month: '2026-12', minimumHsnDigits: 4, transactions: rows, review: {} }).problems.join(' '), /Table 9B/);
});

test('purchase returns keep paid amounts intact, reverse GST, and retry safely after insufficient stock', async () => {
  const payload = purchase({ amountPaid: 10, items: [line('rice', 3, 20, 18, 1)] });
  const bill = await postPurchase(payload);
  assert.equal(bill.status, 200, await bill.clone().text());
  const { invoice } = await bill.json();
  const first = returnPayload('purchases', invoice.id, 1);
  assert.equal((await sendReturn(first, 'billing')).status, 403);
  const result = await sendReturn(first, 'buyer');
  assert.equal(result.status, 200, await result.clone().text());
  const partial = await result.json();
  assert.equal(partial.note.type, 'purchase_debit_note');
  assert.equal(partial.note.grandTotal, 23.21);
  assert.equal(invoiceBalanceDue(partial.invoice), 36.41);
  assert.equal((await item.get()).get('currentStock'), 12);
  const last = returnPayload('purchases', invoice.id, 2);
  await item.update({ currentStock: 9 });
  assert.equal((await sendReturn(last, 'buyer')).status, 409);
  assert.equal((await transactions.doc(invoice.id).get()).get('returnedTotal'), 23.21);
  assert.equal((await transactions.get()).size, 3);
  await item.update({ currentStock: 12 });
  const response = await sendReturn(last, 'buyer');
  assert.equal(response.status, 200, await response.clone().text());
  const complete = await response.json();
  assert.equal(complete.invoice.returnedTotal, 69.62);
  assert.equal(complete.invoice.amountPaid, 10);
  assert.equal(invoiceBalanceDue(complete.invoice), 0);
  assert.equal((await (await sendReturn(last, 'buyer')).json()).note.id, complete.note.id);
  assert.equal((await item.get()).get('currentStock'), 10);
  assert.equal((await item.get()).get('stockByGodown')[0].quantity, 8);

  const rows = (await transactions.get()).docs.map(doc => ({ id: doc.id, ...doc.data() }));
  const { asOf, prior, dayBook } = verifyReturnReports(rows, 'supplier');
  assert.equal(asOf.ledger.closingBalance, -10);
  assert.equal(asOf.taxablePurchases, 0);
  assert.equal(asOf.inputGST, 0);
  assert.equal(prior.inputGST, 10.62);
  assert.equal(asOf.cash.outflows, 10);
  assert.equal(dayBook.filter(row => row[1] === 'purchase debit note').length, 2);
});

test('a mixed purchase receives product stock and records its initial payment exactly once', async () => {
  const payload = purchase({
    amountPaid: 20,
    items: [...purchase().items, { ...line('', 1, 5, 0), name: 'Packing' }],
  });
  const responses = await Promise.all([postPurchase(payload), postPurchase(payload)]);
  for (const response of responses) assert.equal(response.status, 200, await response.clone().text());
  const [{ invoice, payment }, replay] = await Promise.all(responses.map(response => response.json()));
  assert.equal(replay.payment.id, payment.id);
  assert.equal(invoice.partyName, 'Sample Supplier');
  assert.equal(invoice.grandTotal, 95.74);
  assert.equal(invoice.status, 'partially_paid');
  assert.equal(payment.type, 'payment_out');
  assert.equal(payment.linkedInvoiceId, invoice.id);
  assert.equal(purchaseCashPayments([invoice, payment], [invoice, payment]), 20);
  assert.equal(purchaseCashPayments([invoice], [invoice, payment]), 0);
  assert.equal((await item.get()).get('currentStock'), 13.5);
  assert.equal((await item.get()).get('stockByGodown')[0].quantity, 8);
  assert.equal((await business.collection('items').doc('delivery').get()).get('currentStock'), undefined);
  const [movement] = (await movements.get()).docs;
  assert.equal((await movements.get()).size, 1);
  assert.equal(movement.get('invoiceId'), invoice.id);
  assert.equal(movement.get('quantity'), 3.5);
  assert.equal((await transactions.get()).size, 2);
  assert.equal((await postPurchase(purchase({ billId: invoice.id, revision: 1 }))).status, 409);
});

test('purchase writes require scoped edit permission and reject invalid bills without receiving stock', async () => {
  for (const [actor, status] of [[null, 401], ['viewer', 403], ['billing', 403], ['revoked', 403], ['outsider', 403]]) {
    assert.equal((await postPurchase(purchase(), actor)).status, status);
  }
  for (const payload of [
    purchase({ amountPaid: 1000 }), purchase({ items: [line('missing-item', 1)] }),
    purchase({ partyId: 'sample' }), purchase({ items: [line('', 1)] }),
  ]) assert.equal((await postPurchase(payload)).status, 400);
  assert.equal((await transactions.get()).size, 0);
  assert.equal((await item.get()).get('currentStock'), 10);
});

test('unpaid edits receive and reverse only the net quantity and reject stale or unavailable reversals', async () => {
  const original = purchase();
  assert.equal((await postPurchase(original)).status, 200);
  const raised = purchase({ billId: original.requestId, revision: 1, items: [line('rice', 5)] });
  assert.equal((await postPurchase(raised)).status, 200);
  const reduced = purchase({ billId: original.requestId, revision: 2, items: [line('rice', 2)] });
  assert.equal((await postPurchase(reduced)).status, 200);
  assert.equal((await postPurchase(reduced)).status, 200);
  assert.equal((await postPurchase({ ...raised, requestId: randomUUID() })).status, 409);
  assert.equal((await item.get()).get('currentStock'), 12);
  assert.deepEqual((await movements.get()).docs.map(doc => doc.get('quantity')).sort(), [1.5, 3, 3.5]);
  await item.update({ stockByGodown: [{ godownId: 'north', quantity: 12 }] });
  const blocked = await postPurchase(purchase({ billId: original.requestId, revision: 3, items: [line('delivery', 1)] }));
  assert.equal(blocked.status, 409);
  assert.match(await blocked.text(), /global pool/);
  assert.equal((await transactions.doc(original.requestId).get()).get('purchaseRevision'), 3);
  assert.equal((await item.get()).get('currentStock'), 12);
  assert.equal((await movements.get()).size, 3);
});

test('a rejected purchase write rolls back its bill, stock and request receipt and can be retried', async () => {
  const payload = purchase({ amountPaid: 10 });
  const collision = transactions.doc('pay-' + payload.requestId);
  await collision.create({ synthetic: true });
  assert.equal((await postPurchase(payload)).status, 503);
  assert.equal((await transactions.doc(payload.requestId).get()).exists, false);
  assert.equal((await business.collection('_purchaseRequests').doc(payload.requestId).get()).exists, false);
  assert.equal((await item.get()).get('currentStock'), 10);
  assert.equal((await movements.get()).size, 0);
  await collision.delete();
  assert.equal((await postPurchase(payload)).status, 200);
  assert.equal((await item.get()).get('currentStock'), 13.5);
  assert.equal((await transactions.get()).size, 2);
  assert.equal((await movements.get()).size, 1);
});

test('clean and older scanned drafts post only when reviewed and legacy posted quantities are protected', async () => {
  for (const [draftId, status] of [['new-draft', 'draft'], ['scanned-draft', 'unpaid']]) {
    const draft = { type: 'purchase_invoice', status, category: 'Scanned Receipt', amountPaid: 0, items: [line('', 2)] };
    assert.equal(isPostedTransaction(draft), false);
    await transactions.doc(draftId).create(draft);
    const payload = purchase({ number: draftId, billId: draftId, revision: 0, items: [line('rice', 2)] });
    assert.equal((await postPurchase(payload)).status, 200);
    assert.equal((await postPurchase(payload)).status, 200);
    assert.equal(isPostedTransaction((await transactions.doc(draftId).get()).data()), true);
  }
  assert.equal((await item.get()).get('currentStock'), 14);
  await transactions.doc('legacy-bill').create({ type: 'purchase_invoice', status: 'unpaid', amountPaid: 0, items: [line('rice', 1)] });
  assert.equal((await postPurchase(purchase({ billId: 'legacy-bill', revision: 0, items: [line('rice', 2)] }))).status, 409);
  assert.equal((await postPurchase(purchase({ number: 'OLD', billId: 'legacy-bill', revision: 0, items: [line('rice', 1, 50)] }))).status, 200);
  assert.equal((await item.get()).get('currentStock'), 14);
  assert.equal((await movements.get()).size, 2);
});

async function seedPurchaseOrder(overrides = {}) {
  const ref = transactions.doc('purchase-order');
  await ref.create({
    type: 'purchase_order', status: 'sent', number: 'ORDER-13', partyId: 'supplier',
    partyName: 'Sample Supplier', items: purchase().items, ...overrides,
  });
  return ref;
}

test('concurrent conversions with different requests produce one bill with reciprocal links and one receipt', async () => {
  const order = await seedPurchaseOrder();
  const payload = purchase({ orderId: order.id, amountPaid: 10 });
  const requests = [payload, { ...payload, requestId: randomUUID() }];
  const results = await Promise.all(requests.map(async request => {
    const response = await postPurchase(request);
    assert.equal(response.status, 200, await response.clone().text());
    return response.json();
  }));
  assert.equal(results.filter(result => result.alreadyBilled).length, 1);
  const bill = results[0].invoice;
  assert.equal(results[1].invoice.id, bill.id);
  assert.equal(bill.linkedPurchaseBillId, order.id);
  assert.deepEqual(bill.items.map(({ quantity }) => quantity), [2.5, 1, 1]);
  assert.equal((await order.get()).get('status'), 'fully_billed');
  assert.equal((await order.get()).get('linkedPurchaseBillId'), bill.id);
  assert.equal((await transactions.get()).size, 3);
  assert.equal((await movements.get()).size, 1);
  assert.equal((await item.get()).get('currentStock'), 13.5);
  const original = requests[results.findIndex(result => !result.alreadyBilled)];
  const replay = await (await postPurchase(original)).json();
  assert.equal(replay.invoice.id, bill.id);
  assert.equal(replay.order.linkedPurchaseBillId, bill.id);
  assert.equal(replay.payment.grandTotal, 10);
});

test('two receipts fulfill original order lines atomically and a stale duplicate cannot consume available stock', async () => {
  const order = await seedPurchaseOrder();
  const onLine = (index, itemId, quantity) => ({ ...line(itemId, quantity, 20), orderLineIndex: index });
  const initial = purchase({ orderId: order.id, orderRevision: 0, items: [onLine(0, 'rice', 1.25)], amountPaid: 10 });
  assert.equal((await postPurchase(initial, 'viewer')).status, 403);
  assert.equal((await postPurchase(initial, 'billing')).status, 403);
  for (const items of [[onLine(0, 'rice', 3)], [onLine(1, 'delivery', 1)], [onLine(0, 'rice', 1), onLine(0, 'rice', 1)]]) {
    assert.equal((await postPurchase({ ...initial, amountPaid: 0, items })).status, 409);
  }

  const requests = [initial, { ...initial, requestId: randomUUID() }];
  const concurrent = await Promise.all(requests.map(request => postPurchase(request)));
  assert.deepEqual(concurrent.map(result => result.status).sort(), [200, 409]);
  const winner = concurrent.findIndex(result => result.ok);
  assert.match(await concurrent[1 - winner].text(), /order has changed/);
  const first = await concurrent[winner].json();
  assert.equal(first.order.status, 'partially_billed');
  assert.deepEqual(first.order.orderReceivedUnits, [1_250_000, 0, 0]);
  assert.equal(first.invoice.items[0].orderLineIndex, 0);
  assert.equal(first.payment.amountPaid, 10);
  assert.equal((await item.get()).get('currentStock'), 11.25);
  const firstReplay = await (await postPurchase(requests[winner])).json();
  assert.equal(firstReplay.invoice.id, first.invoice.id);
  assert.equal(firstReplay.payment.id, first.payment.id);
  assert.equal((await movements.get()).size, 1);
  const reusedNumber = await postPurchase({ ...initial, requestId: randomUUID(), orderRevision: 1, number: initial.number.toLowerCase() });
  assert.equal(reusedNumber.status, 409);
  assert.match(await reusedNumber.text(), /bill with this number/i);

  const final = purchase({ orderId: order.id, orderRevision: 1, number: 'BILL-QA-2',
    items: [onLine(0, 'rice', 1.25), onLine(1, 'rice', 1), onLine(2, 'delivery', 1)] });
  const collision = movements.doc(`purchase-${final.requestId}-rice`);
  await collision.create({ synthetic: true });
  assert.equal((await postPurchase(final)).status, 503);
  assert.equal((await order.get()).get('purchaseRevision'), 1);
  assert.equal((await item.get()).get('currentStock'), 11.25);
  await collision.delete();
  const finalResponse = await postPurchase(final);
  assert.equal(finalResponse.status, 200, await finalResponse.clone().text());
  const second = await finalResponse.json();
  assert.equal(second.order.status, 'fully_billed');
  assert.equal(second.order.purchaseRevision, 2);
  assert.deepEqual(second.order.orderReceivedUnits, [2_500_000, 1_000_000, 1_000_000]);
  assert.equal(second.order.linkedPurchaseBillId, first.invoice.id);
  assert.equal(second.invoice.linkedPurchaseBillId, order.id);
  assert.equal((await item.get()).get('currentStock'), 13.5);
  assert.equal((await movements.get()).size, 2);
  assert.equal((await postPurchase({ ...final, requestId: randomUUID(), orderRevision: 2 })).status, 409);
  const earlier = await (await postPurchase(requests[winner])).json();
  assert.equal(earlier.order.status, 'fully_billed');
  assert.equal(earlier.invoice.id, first.invoice.id);
  const edit = purchase({ billId: second.invoice.id, revision: second.invoice.purchaseRevision,
    number: second.invoice.number, items: final.items });
  assert.equal((await postPurchase({ ...edit, items: final.items.slice(1) })).status, 409);
  assert.equal((await postPurchase({ ...edit, number: first.invoice.number })).status, 409);
  assert.equal((await postPurchase(edit)).status, 200);
  assert.equal((await item.get()).get('currentStock'), 13.5);
  assert.equal((await transactions.get()).size, 4);
});

test('purchase order conversion rolls back the order link on write failure and can retry', async () => {
  const order = await seedPurchaseOrder();
  const payload = purchase({ orderId: order.id, amountPaid: 10 });
  const collision = transactions.doc('pay-' + payload.requestId);
  await collision.create({ synthetic: true });
  assert.equal((await postPurchase(payload)).status, 503);
  assert.equal((await order.get()).get('status'), 'sent');
  assert.equal((await order.get()).get('linkedPurchaseBillId'), undefined);
  assert.equal((await transactions.doc(payload.requestId).get()).exists, false);
  assert.equal((await item.get()).get('currentStock'), 10);
  assert.equal((await movements.get()).size, 0);
  await collision.delete();
  assert.equal((await postPurchase(payload)).status, 200);
  assert.equal((await order.get()).get('linkedPurchaseBillId'), payload.requestId);
  assert.equal((await item.get()).get('currentStock'), 13.5);
});

test('conversion links a previously posted orphan without adding stock or an initial payment', async () => {
  const order = await seedPurchaseOrder();
  await transactions.doc('old-bill').create({
    type: 'purchase_invoice', status: 'unpaid', linkedPurchaseBillId: order.id,
    partyId: 'supplier', items: purchase().items, amountPaid: 0,
  });
  const response = await postPurchase(purchase({ orderId: order.id, amountPaid: 10 }));
  assert.equal(response.status, 200, await response.clone().text());
  const recovered = await response.json();
  assert.equal(recovered.invoice.id, 'old-bill');
  assert.equal(recovered.alreadyBilled, true);
  assert.equal(recovered.order.status, 'fully_billed');
  assert.equal((await order.get()).get('linkedPurchaseBillId'), 'old-bill');
  assert.equal((await transactions.get()).size, 2);
  assert.equal((await movements.get()).size, 0);
  assert.equal((await item.get()).get('currentStock'), 10);
});

test('a legacy converted draft becomes the bill once and a replay uses its original ID', async () => {
  const order = await seedPurchaseOrder({ status: 'fully_billed' });
  await transactions.doc('old-draft').create({
    type: 'purchase_invoice', status: 'draft', linkedPurchaseBillId: order.id,
    partyId: 'supplier', items: purchase().items, amountPaid: 0,
  });
  const payload = purchase({ orderId: order.id });
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await postPurchase(payload);
    assert.equal(response.status, 200, await response.clone().text());
    const saved = await response.json();
    assert.equal(saved.invoice.id, 'old-draft');
    assert.equal(saved.order.linkedPurchaseBillId, 'old-draft');
  }
  assert.equal((await transactions.get()).size, 2);
  assert.equal((await movements.get()).size, 1);
  assert.equal((await item.get()).get('currentStock'), 13.5);
});

test('conversion preserves vendor and quantities, rejects unavailable orders, and guards edits to a linked bill', async () => {
  const order = await seedPurchaseOrder();
  for (const partial of [
    { items: [line('rice', 2.5)] }, { partyId: 'walk-in' }, { orderId: 'missing-order' },
  ]) assert.equal((await postPurchase(purchase({ orderId: order.id, ...partial }))).status, 409);
  assert.equal((await postPurchase(purchase({ orderId: order.id }), 'viewer')).status, 403);
  await order.update({ status: 'cancelled' });
  assert.equal((await postPurchase(purchase({ orderId: order.id }))).status, 409);
  await order.update({ status: 'partially_billed' });
  assert.equal((await postPurchase(purchase({ orderId: order.id }))).status, 409);
  await order.update({ status: 'sent' });
  assert.equal((await item.get()).get('currentStock'), 10);
  const conversion = purchase({ orderId: order.id });
  assert.equal((await postPurchase(conversion)).status, 200);
  const edit = { billId: conversion.requestId, revision: 1 };
  assert.equal((await postPurchase(purchase({ ...edit, items: [line('rice', 1)] }))).status, 409);
  assert.equal((await postPurchase(purchase({ ...edit, partyId: 'walk-in' }))).status, 409);
  assert.equal((await postPurchase(purchase({ ...edit, number: 'Corrected' }))).status, 200);
  assert.equal((await order.get()).get('linkedPurchaseBillId'), conversion.requestId);
  assert.equal((await movements.get()).size, 1);
  assert.equal((await item.get()).get('currentStock'), 13.5);
});

test('conflicting historical order links require review and never create an additional bill', async () => {
  const order = await seedPurchaseOrder();
  for (const id of ['old-a', 'old-b']) await transactions.doc(id).create({
    type: 'purchase_invoice', status: 'unpaid', linkedPurchaseBillId: order.id,
    partyId: 'supplier', items: purchase().items, amountPaid: 0,
  });
  const response = await postPurchase(purchase({ orderId: order.id }));
  assert.equal(response.status, 409);
  assert.match(await response.text(), /conflicting bill links/);
  assert.equal((await transactions.get()).size, 3);
  assert.equal((await item.get()).get('currentStock'), 10);
});

test('conversion preserves a custom vendor and named custom lines', async () => {
  const lines = [...purchase().items, { ...line('walk-in', 1, 12, 0), name: 'Packing' }];
  const order = await seedPurchaseOrder({ partyId: 'walk-in', partyName: 'Outside Supplier', items: lines });
  const payload = purchase({ orderId: order.id, partyId: 'walk-in', vendorName: 'Outside Supplier', items: lines });
  assert.equal((await postPurchase({ ...payload, vendorName: 'Different Supplier' })).status, 409);
  const response = await postPurchase(payload);
  assert.equal(response.status, 200, await response.clone().text());
  const { invoice } = await response.json();
  assert.equal(invoice.partyName, 'Outside Supplier');
  assert.equal(invoice.items.at(-1).name, 'Packing');
  assert.equal((await item.get()).get('currentStock'), 13.5);
});
