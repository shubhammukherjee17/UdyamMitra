import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { after, before, beforeEach, test } from 'node:test';
import { deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

assert.match(process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
process.env.FIREBASE_PROJECT_ID = 'demo-udyammitra-auth-test';
const resolver = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier.startsWith('@/') ? new URL(`../../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context);
  },
});
const { POST } = await import('../../app/api/clinic/bill/route.ts');
const { POST: POST_SETTLEMENT } = await import('../../app/api/clinic/settlement/route.ts');
const { POST: POST_OPERATION } = await import('../../app/api/clinic/operations/route.ts');
const { clinicBillAge } = await import('../../lib/clinic/settlement.ts');
const { getFirebaseAdmin } = await import('../../lib/firebase/admin.ts');
const app = getFirebaseAdmin();
const db = getFirestore(app);
const users = {};
let workspace, stock, patient;

before(async () => {
  for (const name of ['owner', 'editor', 'viewer', 'revoked', 'outsider']) {
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=synthetic`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `clinic-bill-${name}@example.test`, password: 'Synthetic-clinic-bill-test!' }),
    });
    assert.equal(response.status, 200);
    users[name] = await response.json();
  }
});

beforeEach(async () => {
  workspace = db.collection('businesses').doc();
  stock = workspace.collection('clinic_inventory').doc('legacy-stock-key');
  patient = workspace.collection('clinic_patients').doc('legacy-patient-key');
  const batch = db.batch();
  batch.set(workspace, { ownerId: users.owner.localId, industry: 'pharmacy' });
  for (const name of ['editor', 'viewer', 'revoked']) {
    batch.set(workspace.collection('members').doc(users[name].localId), {
      status: name === 'revoked' ? 'revoked' : 'active', permissions: { clinic: name === 'viewer' ? 'view' : 'edit' },
    });
  }
  batch.set(stock, { id: 'medicine', name: 'Synthetic sample', currentStock: 10, batchNumber: 'TEST-BATCH', unit: 'Pcs' });
  batch.set(patient, { id: 'patient', name: 'Synthetic patient', phone: '5550000', uhid: 'TEST-ID', totalSpent: 5, outstandingBalance: 1 });
  batch.set(workspace.collection('clinic_patients').doc('same-name'), { name: 'Synthetic patient', totalSpent: 6 });
  batch.set(workspace.collection('clinic_settings').doc('general'), { billPrefix: 'TEST' });
  await batch.commit();
});

after(async () => { await deleteApp(app); resolver.deregister(); });

const service = { id: 'service-line', name: 'Synthetic consultation', type: 'service', quantity: 1, unitPrice: 100, discount: 0, taxRate: 0 };
const medicine = { id: 'stock-line', itemId: 'medicine', name: 'Synthetic sample', type: 'medicine', quantity: 2.5, unitPrice: 20, discount: 0, taxRate: 5 };
const payload = (overrides = {}) => ({
  businessId: workspace.id, requestId: randomUUID(), date: '2026-12-01', patient: { id: 'patient' },
  items: [service, medicine], overallDiscount: 0, amountPaid: 20, paymentMethod: 'Cash', ...overrides,
});
const post = (body, actor = 'editor') => POST(new Request('http://localhost/api/clinic/bill', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${users[actor].idToken}` } : {}) },
  body: JSON.stringify(body),
}));
const count = async name => (await workspace.collection(name).get()).size;

const operationInput = (operation, data) => ({ businessId: workspace.id, requestId: randomUUID(), operation, data });
const postOperation = (body, actor = 'editor') => POST_OPERATION(new Request('http://localhost/api/clinic/operations', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${users[actor].idToken}` } : {}) },
  body: JSON.stringify(body),
}));

test('clinic supplier purchases commit stock, movements, vendor totals and the audit together', async () => {
  const supplier = workspace.collection('clinic_suppliers').doc('legacy-supplier-key');
  await supplier.create({ id: 'supplier', name: 'Synthetic supplier', outstandingBalance: 5, totalPurchases: 9 });
  const line = {
    id: 'stock-line', itemId: 'medicine', itemName: 'Synthetic sample', category: 'Tablets',
    batchNumber: 'TEST-BATCH', expiryDate: '', quantity: 2.5, unit: 'Pcs', unitPrice: 20, taxRate: 5,
  };
  const input = operationInput('purchase', {
    supplierId: 'supplier', invoiceNumber: 'TEST-01', invoiceDate: '2026-12-01', amountPaid: 20, paymentMethod: 'Cash',
    items: [line, { ...line, id: 'new-line', itemId: undefined, batchNumber: 'NEW-BATCH', quantity: 1 }],
  });
  const failure = workspace.collection('clinic_audits').doc(`purchase-${input.requestId}`);
  await failure.create({ action: 'synthetic_failure' });
  const failed = await postOperation(input);
  assert.equal(failed.status, 503);
  assert.match((await failed.json()).error, /Retry this form/);
  assert.equal(await count('clinic_purchases'), 0);
  assert.equal(await count('clinic_stock_adjustments'), 0);
  assert.equal(await count('clinic_inventory'), 1);
  assert.equal((await supplier.get()).get('outstandingBalance'), 5);
  assert.equal((await stock.get()).get('currentStock'), 10);
  await failure.delete();

  const response = await postOperation(input);
  assert.equal(response.status, 200);
  const saved = await response.json();
  assert.equal(saved.purchase.grandTotal, 73.5);
  assert.equal(saved.purchase.balanceDue, 53.5);
  assert.equal(saved.audit.action, 'recorded_purchase');
  assert.equal(await count('clinic_stock_adjustments'), 2);
  assert.equal((await stock.get()).get('currentStock'), 12.5);
  assert.equal((await supplier.get()).get('outstandingBalance'), 58.5);
  assert.equal((await supplier.get()).get('totalPurchases'), 82.5);
  const newItem = saved.purchase.items[1].itemId;
  assert.equal((await workspace.collection('clinic_inventory').doc(newItem).get()).get('batchNumber'), 'NEW-BATCH');
  assert.equal((await postOperation(input)).status, 200);
  assert.equal((await postOperation({ ...input, requestId: randomUUID() })).status, 409);
  assert.equal((await postOperation({
    ...input, requestId: randomUUID(), data: { ...input.data, invoiceNumber: 'TEST-02', items: [{ ...line, batchNumber: 'DIFFERENT' }] },
  })).status, 409);
  assert.equal(await count('clinic_purchases'), 1);
  assert.equal((await stock.get()).get('currentStock'), 12.5);
  const later = await postOperation({
    ...input, requestId: randomUUID(), data: { ...input.data, invoiceDate: '2027-12-01' },
  });
  assert.equal(later.status, 200);
  assert.equal(await count('clinic_purchases'), 2);
});

test('clinic adjustments and expenses enforce edit access and persist exactly once', async () => {
  const adjustment = operationInput('adjustment', { itemId: 'medicine', type: 'reduce', quantity: 2.25, reason: 'Expired' });
  const expense = operationInput('expense', { date: '2026-12-01', category: 'Rent', amount: 175.25, paymentMethod: 'UPI', paidTo: 'Synthetic payee' });
  for (const actor of [null, 'viewer', 'revoked', 'outsider']) {
    assert.equal((await postOperation(adjustment, actor)).status, actor ? 403 : 401);
    assert.equal((await postOperation(expense, actor)).status, actor ? 403 : 401);
  }
  assert.equal((await postOperation({ ...adjustment, data: { ...adjustment.data, quantity: 11 } })).status, 409);
  assert.equal(await count('clinic_stock_adjustments'), 0);
  assert.equal((await postOperation(adjustment)).status, 200);
  assert.equal((await postOperation(adjustment)).status, 200);
  assert.equal((await stock.get()).get('currentStock'), 7.75);
  assert.equal(await count('clinic_stock_adjustments'), 1);
  assert.equal((await postOperation({ ...expense, data: { ...expense.data, amount: 1.005 } })).status, 400);
  assert.equal(await count('clinic_expenses'), 0);
  assert.equal((await postOperation(expense, 'owner')).status, 200);
  assert.equal((await postOperation(expense, 'owner')).status, 200);
  const saved = await workspace.collection('clinic_expenses').doc(`expense-${expense.requestId}`).get();
  assert.equal(saved.get('amount'), 175.25);
  assert.equal(await count('clinic_expenses'), 1);
  assert.equal(await count('clinic_audits'), 2);
});

test('service-only posting leaves stock untouched and persists an inline patient and their exact bill', async () => {
  const input = payload({
    items: [{ ...service, unitPrice: 1, taxRate: 5 }], amountPaid: 0,
    patient: { name: 'New synthetic patient', phone: '5550001', age: 27, gender: 'Other' },
  });
  const response = await post(input, 'owner');
  assert.equal(response.status, 200);
  const { bill, patient: created } = await response.json();
  assert.match(bill.billNumber, /^TEST-2026-/);
  assert.equal(bill.grandTotal, 1.05);
  assert.equal(Math.round((bill.cgstTotal + bill.sgstTotal) * 100), 5);
  assert.equal(created.id, bill.patientId);
  assert.equal((await workspace.collection('clinic_patients').doc(created.id).get()).get('outstandingBalance'), 1.05);
  assert.equal((await stock.get()).get('currentStock'), 10);
  assert.equal(await count('clinic_stock_adjustments'), 0);
  assert.equal(await count('clinic_payments'), 0);
});

test('mixed bills aggregate repeated stock lines and replay without duplicating ledger entries', async () => {
  const input = payload({ items: [service, medicine, { ...medicine, id: 'stock-line-2', quantity: 0.5 }] });
  const response = await post(input);
  assert.equal(response.status, 200);
  const saved = await response.json();
  assert.equal(saved.bill.grandTotal, 163);
  assert.equal(saved.bill.balanceDue, 143);
  assert.equal(saved.bill.items[1].batchNumber, 'TEST-BATCH');
  assert.equal(saved.movements[0].quantity, 3);
  assert.equal((await stock.get()).get('currentStock'), 7);
  assert.equal((await patient.get()).get('totalSpent'), 168);
  assert.equal((await patient.get()).get('outstandingBalance'), 144);
  assert.equal((await workspace.collection('clinic_patients').doc('same-name').get()).get('totalSpent'), 6);
  const retry = await post(input);
  assert.equal(retry.status, 200);
  assert.deepEqual((await retry.json()).bill, saved.bill);
  assert.equal((await post({ ...input, amountPaid: 21 })).status, 409);
  for (const collection of ['clinic_bills', 'clinic_payments', 'clinic_stock_adjustments', 'clinic_audits', '_clinicBillRequests']) {
    assert.equal(await count(collection), 1);
  }
});

test('a failed stock movement rolls back the entire posting and an identical retry succeeds', async () => {
  const input = payload({ patient: { name: 'Retry patient', age: 31, gender: 'Other', phone: '5550001' } });
  const blockingMovement = workspace.collection('clinic_stock_adjustments').doc(`bill-${input.requestId}-0`);
  await blockingMovement.create({ reason: 'Synthetic failure fixture' });
  const failure = await post(input);
  assert.equal(failure.status, 503);
  assert.match((await failure.json()).error, /Retry/);
  assert.equal((await stock.get()).get('currentStock'), 10);
  assert.equal(await count('clinic_patients'), 2);
  for (const name of ['clinic_bills', 'clinic_payments', 'clinic_audits', '_clinicBillRequests']) assert.equal(await count(name), 0);
  await blockingMovement.delete();
  assert.equal((await post(input)).status, 200);
  assert.equal((await post(input)).status, 200);
  assert.equal((await stock.get()).get('currentStock'), 7.5);
  assert.equal(await count('clinic_bills'), 1);
  assert.equal(await count('clinic_payments'), 1);
  assert.equal(await count('clinic_stock_adjustments'), 1);
  assert.equal(await count('clinic_patients'), 3);
});

test('competing staff bills cannot oversell the same pharmacy item', async () => {
  const lines = [{ ...medicine, quantity: 7 }];
  const responses = await Promise.all([post(payload({ items: lines })), post(payload({ items: lines }), 'owner')]);
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
  assert.equal((await stock.get()).get('currentStock'), 3);
  assert.equal(await count('clinic_bills'), 1);
});

test('posting requires a clinic editor and valid item identity and payment', async () => {
  const input = payload();
  assert.equal((await post(input, null)).status, 401);
  for (const actor of ['outsider', 'viewer', 'revoked']) assert.equal((await post(input, actor)).status, 403);
  assert.equal((await post(payload({ items: [{ ...medicine, itemId: undefined }] }))).status, 400);
  assert.equal((await post(payload({ amountPaid: 900 }))).status, 400);
  assert.equal((await post(payload({ items: [{ ...medicine, itemId: 'absent' }] }))).status, 409);
  await workspace.update({ industry: 'retail' });
  assert.equal((await post(input, 'owner')).status, 403);
  assert.equal(await count('clinic_bills'), 0);
  assert.equal((await stock.get()).get('currentStock'), 10);
});

const settle = (billId, details, actor = 'editor') => POST_SETTLEMENT(new Request('http://localhost/api/clinic/settlement', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${users[actor].idToken}` } : {}) },
  body: JSON.stringify({ businessId: workspace.id, billId, requestId: randomUUID(), ...details }),
}));

async function unpaidBill() {
  const response = await post(payload({ items: [service], amountPaid: 0 }));
  assert.equal(response.status, 200);
  return (await response.json()).bill;
}

test('partial and full collections update the same bill, patient and audit once', async () => {
  const bill = await unpaidBill();
  const partial = { action: 'collect', amount: 35.25, paymentMethod: 'Cash', requestId: randomUUID() };
  let response = await settle(bill.id, partial);
  assert.equal(response.status, 200);
  let result = await response.json();
  assert.equal(result.bill.amountPaid, 35.25);
  assert.equal(result.bill.balanceDue, 64.75);
  assert.equal(result.bill.paymentStatus, 'partially_paid');
  assert.equal(result.patient.outstandingBalance, 64.75);
  assert.equal(result.audit.action, 'collected_payment');
  assert.equal(result.payment.kind, 'payment');
  assert.equal((await settle(bill.id, partial)).status, 200);
  assert.equal((await settle(bill.id, { ...partial, amount: 12 })).status, 409);
  assert.equal((await settle(bill.id, { action: 'collect', amount: 65, paymentMethod: 'Cash' })).status, 409);
  assert.equal((await settle(bill.id, { action: 'collect', amount: 0.001, paymentMethod: 'Cash' })).status, 400);
  response = await settle(bill.id, { action: 'collect', amount: 64.75, paymentMethod: 'UPI' });
  assert.equal(response.status, 200);
  result = await response.json();
  assert.equal(result.bill.paymentStatus, 'paid');
  assert.equal(result.bill.balanceDue, 0);
  assert.equal((await patient.get()).get('outstandingBalance'), 0);
  assert.equal(await count('clinic_payments'), 2);
  assert.equal(await count('clinic_audits'), 3);
  assert.equal((await settle(bill.id, { ...partial, requestId: randomUUID() })).status, 409);
});

test('partial and full refunds record cash out and credit without reopening aging', async () => {
  const response = await post(payload({ items: [service], amountPaid: 'full' }));
  const { bill } = await response.json();
  assert.equal((await settle(bill.id, { action: 'cancel', reason: 'Synthetic cancellation' })).status, 409);
  const refund = { action: 'refund', amount: 20, paymentMethod: 'UPI', reason: 'Synthetic refund', requestId: randomUUID() };
  const first = await settle(bill.id, refund);
  assert.equal(first.status, 200);
  const result = await first.json();
  assert.equal(result.payment.kind, 'refund');
  assert.equal(result.payment.paymentMethod, 'UPI');
  assert.equal(result.bill.refundAmount, 20);
  assert.equal(result.bill.balanceDue, 0);
  assert.equal(result.patient.totalSpent, 80);
  assert.equal((await settle(bill.id, refund)).status, 200);
  assert.equal((await settle(bill.id, { ...refund, requestId: randomUUID(), amount: 81 })).status, 409);
  const remainder = await settle(bill.id, { ...refund, requestId: randomUUID(), amount: 80 });
  assert.equal(remainder.status, 200);
  const final = await remainder.json();
  assert.equal(final.bill.paymentStatus, 'refunded');
  assert.equal(final.bill.refundAmount, 100);
  assert.equal(final.patient.totalSpent, 0);
  assert.equal(final.patient.outstandingBalance, 0);
  assert.equal(await count('clinic_payments'), 3);
  assert.equal((await settle(bill.id, { ...refund, requestId: randomUUID() })).status, 409);
});

test('cancellation removes only the linked invoice from the patient balance and is idempotent', async () => {
  const first = await unpaidBill();
  const second = await unpaidBill();
  const cancellation = { action: 'cancel', reason: 'Entered twice', requestId: randomUUID() };
  const response = await settle(first.id, cancellation);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.bill.paymentStatus, 'cancelled');
  assert.equal(result.bill.balanceDue, 0);
  assert.equal(result.audit.action, 'cancelled_bill');
  assert.equal(result.patient.outstandingBalance, 100);
  assert.equal(result.patient.totalSpent, 100);
  assert.equal((await workspace.collection('clinic_bills').doc(second.id).get()).get('balanceDue'), 100);
  assert.equal((await settle(first.id, cancellation)).status, 200);
  assert.equal((await settle(first.id, { ...cancellation, requestId: randomUUID() })).status, 409);
  assert.equal(await count('clinic_payments'), 0);
  assert.equal(await count('clinic_audits'), 3);
  assert.equal(clinicBillAge('2026-12-10T00:00:00.000Z', new Date(2026, 11, 3)), 0);
  assert.equal(clinicBillAge('2026-11-26T00:00:00.000Z', new Date(2026, 11, 3)), 7);
});

test('failed settlement leaves bill, patient, records, and receipt unchanged before retry', async () => {
  const bill = await unpaidBill();
  const collection = { action: 'collect', amount: 50, paymentMethod: 'Cash', requestId: randomUUID() };
  const collision = workspace.collection('clinic_audits').doc(`settlement-${collection.requestId}`);
  await collision.create({ action: 'synthetic_failure' });
  assert.equal((await settle(bill.id, collection)).status, 503);
  assert.equal((await workspace.collection('clinic_bills').doc(bill.id).get()).get('balanceDue'), 100);
  assert.equal((await patient.get()).get('outstandingBalance'), 101);
  assert.equal(await count('clinic_payments'), 0);
  assert.equal(await count('_clinicSettlementRequests'), 0);
  await collision.delete();
  assert.equal((await settle(bill.id, collection)).status, 200);
  assert.equal((await settle(bill.id, collection)).status, 200);
  assert.equal((await patient.get()).get('outstandingBalance'), 50);
  assert.equal(await count('clinic_payments'), 1);
  assert.equal(await count('_clinicSettlementRequests'), 1);
});

test('older auto-ID bills reconcile separate collection records without issuing a duplicate', async () => {
  const billId = 'bill-legacy-key';
  const earlier = workspace.collection('clinic_bills').doc('random-old-doc');
  await earlier.set({
    id: billId, billNumber: 'OLD-1', date: '2026-01-01', patientId: 'patient', patientName: 'Synthetic patient',
    grandTotal: 100, amountPaid: 20, balanceDue: 80, paymentStatus: 'partially_paid', paymentMethod: 'Cash',
  });
  await workspace.collection('clinic_payments').doc('historic-collection').set({
    billId, patientId: 'patient', amount: 30, paymentDate: '2026-02-01', paymentMethod: 'Cash',
  });
  const details = { action: 'collect', amount: 50, paymentMethod: 'Cash' };
  for (const actor of [null, 'viewer', 'revoked', 'outsider']) {
    assert.equal((await settle(billId, details, actor)).status, actor ? 403 : 401);
  }
  assert.equal((await settle(billId, { ...details, amount: 51 })).status, 409);
  assert.equal((await settle(billId, details)).status, 200);
  assert.equal((await earlier.get()).get('amountPaid'), 100);
  assert.equal((await patient.get()).get('outstandingBalance'), 0);
  assert.equal(await count('clinic_payments'), 2);
});
