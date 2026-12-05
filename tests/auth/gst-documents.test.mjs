import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { before, after, test } from 'node:test';
import { deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

for (const key of ['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST']) assert.match(process.env[key] ?? '', /^127\.0\.0\.1:\d+$/);
process.env.FIREBASE_PROJECT_ID = 'demo-udyammitra-auth-test';
const aliases = registerHooks({ resolve(name, context, next) {
  return next(name.startsWith('@/') ? new URL(`../../${name.slice(2)}.ts`, import.meta.url).href : name, context);
} });
const { GET, POST } = await import('../../app/api/gst-documents/route.ts');
const { POST: saveInvoice } = await import('../../app/api/sales/invoice/route.ts');
const { getFirebaseAdmin } = await import('../../lib/firebase/admin.ts');
const { scheduleDay } = await import('../../lib/recurring/schedule.ts');
const app = getFirebaseAdmin();
const db = getFirestore(app);
const business = db.collection('businesses').doc();
const actors = {};
const today = scheduleDay(Date.now(), 'Asia/Kolkata');
const sale = { type: 'sale_invoice', status: 'unpaid', date: today, number: 'GST-APP-01', partyId: 'buyer',
  partyName: 'Registered Buyer', grandTotal: 118, subTotal: 100, discountTotal: 0, taxAmountTotal: 18, amountPaid: 0,
  items: [{ itemId: 'item', name: 'Catalog Widget', quantity: 1, rate: 100, taxRate: 18, discount: 0, netAmount: 100, taxAmount: 18, totalAmount: 118 }] };
const scope = { businessId: business.id, invoiceId: 'bill', kind: 'einvoice' };
const prep = { ...scope, action: 'prepare', placeOfSupply: '29', lines: [{ hsn: '847130', unit: 'PCS', service: false }],
  seller: { street: '10 Example Road', city: 'Pune', pin: '411001' }, buyer: { street: '20 Example Lane', city: 'Bengaluru', pin: '560001' } };
const headers = actor => ({ 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${actors[actor].idToken}` } : {}) });
const post = (body, actor = 'owner', handler = POST) => handler(new Request('http://localhost/api/gst-documents', {
  method: 'POST', headers: headers(actor), body: JSON.stringify(body),
}));
const get = (query, actor) => GET(new Request(`http://localhost/api/gst-documents?${new URLSearchParams(query)}`, { headers: headers(actor) }));

before(async () => {
  const batch = db.batch();
  for (const [name, permissions] of [['owner'], ['editor', { sales: 'edit', parties: 'view' }],
    ['viewer', { sales: 'view', parties: 'view' }], ['sales', { sales: 'edit' }], ['outsider']]) {
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=synthetic`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `gst-workflow-${name}@example.test`, password: 'Synthetic-Test-Only', returnSecureToken: true }),
    });
    assert.equal(response.status, 200);
    actors[name] = await response.json();
    if (permissions) batch.set(business.collection('members').doc(actors[name].localId), { status: 'active', permissions });
  }
  batch.set(business, { ownerId: actors.owner.localId, name: 'Registered Seller', gstin: '27AAAAA0000A1Z2' });
  batch.set(business.collection('transactions').doc('bill'), sale);
  batch.set(business.collection('transactions').doc('copy'), sale);
  batch.set(business.collection('parties').doc('buyer'), { name: 'Registered Buyer', type: 'customer', gstin: '29BBBBB0000B1ZP' });
  batch.set(business.collection('items').doc('item'), { type: 'product', name: 'Catalog Widget', currentStock: 5 });
  await batch.commit();
});
after(async () => { await deleteApp(app); aliases.deregister(); });

test('IRP draft, portal rejection, corrected retry and acknowledgement are scoped and idempotent', async () => {
  for (const [actor, expected] of [[null, 401], ['viewer', 403], ['sales', 403], ['outsider', 403]]) assert.equal((await post(prep, actor)).status, expected);
  assert.equal((await get(scope, 'sales')).status, 403);
  const first = await (await post(prep, 'editor')).json();
  assert.equal(first.payload.DocDtls.No, sale.number);
  assert.equal((await (await post(prep, 'editor')).json()).version, first.version);
  assert.equal((await (await get(scope, 'viewer')).json()).status, 'prepared');
  assert.equal((await post({ ...scope, action: 'reject', version: first.version, note: 'Correct dispatch PIN' }, 'editor')).status, 200);
  assert.equal((await (await get(scope, 'owner')).json()).note, 'Correct dispatch PIN');
  const next = await (await post({ ...prep, seller: { ...prep.seller, pin: '411002' } }, 'editor')).json();
  const registration = { ...scope, action: 'record', version: next.version, reference: 'a'.repeat(64), acknowledgement: '123456789012345', date: today };
  assert.equal((await post({ ...registration, version: first.version })).status, 409);
  assert.equal((await post({ ...registration, reference: 'invalid' })).status, 400);
  const party = business.collection('parties').doc('buyer');
  await party.update({ name: 'Changed Buyer' });
  assert.equal((await post(registration)).status, 409);
  await party.update({ name: 'Registered Buyer' });
  assert.deepEqual((await Promise.all([post(registration), post(registration)])).map(response => response.status), [200, 200]);
  assert.equal((await get(scope, 'outsider')).status, 403);
  assert.equal((await (await get(scope, 'owner')).json()).outcome.reference, registration.reference);
  assert.equal((await post(prep)).status, 409);
  const copy = await (await post({ ...prep, invoiceId: 'copy' })).json();
  assert.equal((await post({ ...registration, invoiceId: 'copy', version: copy.version, reference: 'b'.repeat(64) })).status, 409);
  assert.equal((await post({ ...sale, businessId: business.id, invoiceId: 'bill', revision: 0, requestId: randomUUID(),
    items: sale.items.map(({ itemId, quantity, rate, discount, taxRate }) => ({ itemId, quantity, rate, discount, taxRate })),
    type: undefined, status: undefined, grandTotal: undefined, subTotal: undefined, discountTotal: undefined,
    taxAmountTotal: undefined, partyName: undefined }, 'owner', saveInvoice)).status, 409);
});

test('e-way request requires road data and tracks its official number independently of the IRN', async () => {
  const eway = { ...prep, kind: 'eway' };
  assert.equal((await post(eway)).status, 400);
  const response = await post({ ...eway, vehicle: 'MH12AB1234', distance: 800 });
  assert.equal(response.status, 200);
  const draft = await response.json();
  assert.equal(draft.payload.transMode, '1');
  assert.equal(draft.payload.igstValue, 18);
  const result = { ...scope, kind: 'eway', action: 'record', version: draft.version, reference: '123456789012', date: today };
  assert.equal((await post({ ...result, reference: 'short' })).status, 400);
  assert.equal((await post(result)).status, 200);
  assert.equal((await (await get({ ...scope, kind: 'eway' }, 'owner')).json()).outcome.reference, result.reference);
  assert.equal((await (await get(scope, 'owner')).json()).outcome.reference.length, 64);
});
