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
const { GET, POST } = await import('../../app/api/approvals/route.ts');
const { POST: postBill } = await import('../../app/api/purchases/bill/route.ts');
const { POST: postExpense } = await import('../../app/api/expenses/route.ts');
const { getFirebaseAdmin } = await import('../../lib/firebase/admin.ts');
const app = getFirebaseAdmin();
const db = getFirestore(app);
const business = db.collection('businesses').doc();
const businessId = business.id;
const actors = {};
const item = business.collection('items').doc('widget');
const category = business.collection('expenseCategories').doc('rent');
const audits = business.collection('business_audit');
const approvals = business.collection('business_approvals');

before(async () => {
  const batch = db.batch();
  for (const [name, permissions] of [['owner'], ['staff', { purchases: 'edit', expenses: 'edit', inventory: 'edit' }],
    ['colleague', { purchases: 'edit', expenses: 'edit' }], ['viewer', { purchases: 'view', expenses: 'view' }], ['outsider']]) {
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=synthetic`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `approvals-${name}@example.test`, password: 'Synthetic-Test-Only', returnSecureToken: true }),
    });
    assert.equal(response.status, 200);
    actors[name] = await response.json();
    if (name === 'owner') batch.set(business, { ownerId: actors.owner.localId });
    if (permissions) batch.set(business.collection('members').doc(actors[name].localId), { status: 'active', permissions });
  }
  batch.set(item, { type: 'product', name: 'Widget', currentStock: 2, purchasePrice: 50 });
  batch.set(category, { name: 'Rent' });
  await batch.commit();
});

after(async () => { await deleteApp(app); aliases.deregister(); });

const headers = actor => ({ 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${actors[actor].idToken}` } : {}) });
const submit = (kind, input) => ({ action: 'submit', kind, input });
const request = (payload, actor, handler = POST) => handler(new Request('http://localhost/api/approvals', {
  method: 'POST', headers: headers(actor), body: JSON.stringify(payload),
}));
const list = (actor, query = '') => GET(new Request(`http://localhost/api/approvals?businessId=${businessId}${query}`, { headers: headers(actor) }));
const decide = (action, approvalId, note = '') => ({ action, businessId, approvalId, note });
const expense = () => ({ businessId, requestId: randomUUID(), action: 'record', date: '2026-12-04',
  categoryId: category.id, amount: 50, paymentMethod: 'bank', notes: 'Office rent' });

test('policy protects posting and owner approval posts a bill, payment and stock once', async () => {
  const policy = { action: 'policy', businessId, required: true };
  assert.equal((await request(policy, 'staff')).status, 403);
  assert.equal((await request(policy, 'owner')).status, 200);
  const bill = { businessId, requestId: randomUUID(), number: 'APPROVAL-01', date: '2026-12-04', partyId: 'walk-in',
    items: [{ itemId: item.id, quantity: 3, rate: 100, discount: 0, taxRate: 0 }], amountPaid: 75 };
  assert.equal((await request(bill, 'staff', postBill)).status, 403);
  const submission = submit('purchases', bill);
  for (const [actor, status] of [[null, 401], ['viewer', 403], ['outsider', 403], ['staff', 200], ['staff', 200]]) {
    assert.equal((await request(submission, actor)).status, status);
  }
  for (const tab of ['summary', 'pending']) {
    assert.equal((await list('staff', '&tab=' + tab)).status, 403);
    assert.equal((await list('outsider', '&tab=' + tab)).status, 403);
  }
  assert.deepEqual(await (await list('owner', '&tab=summary')).json(), { pending: 1, more: false });
  const pending = await (await list('owner', '&tab=pending')).json();
  assert.equal(pending.requests.length, 1);
  assert.equal(pending.requests[0].status, 'pending');
  assert.equal((await item.get()).get('currentStock'), 2);
  assert.equal((await business.collection('transactions').get()).size, 0);
  assert.equal((await request({ ...submission, input: { ...bill, amountPaid: 100 } }, 'staff')).status, 409);
  assert.deepEqual((await (await list('staff')).json()).requests.map(row => row.id), [bill.requestId]);
  assert.deepEqual((await (await list('colleague')).json()).requests, []);
  assert.equal((await list('colleague', `&after=${bill.requestId}`)).status, 400);
  assert.equal((await list('outsider')).status, 403);
  const approval = decide('approve', bill.requestId);
  assert.equal((await request(approval, 'staff')).status, 403);
  assert.equal((await request(approval, 'outsider')).status, 403);
  const retries = await Promise.all([request(approval, 'owner'), request(approval, 'owner')]);
  assert.deepEqual(retries.map(response => response.status), [200, 200]);
  assert.equal((await request(decide('reject', bill.requestId, 'Duplicate'), 'owner')).status, 409);
  assert.equal((await item.get()).get('currentStock'), 5);
  assert.equal((await business.collection('transactions').get()).size, 2);
  assert.equal((await business.collection('stock_adjustments').get()).size, 1);
  assert.deepEqual(await (await list('owner', '&tab=summary')).json(), { pending: 0, more: false });
  const posted = await business.collection('transactions').doc(bill.requestId).get();
  assert.equal(posted.get('grandTotal'), 300);
  assert.equal(posted.get('amountPaid'), 75);
  assert.equal((await approvals.doc(bill.requestId).get()).get('decision.recordId'), bill.requestId);
  assert.equal((await list('staff', '&tab=audit')).status, 403);
  const audit = (await (await list('owner', '&tab=audit')).json()).events;
  assert.equal(audit.filter(event => event.reference === bill.requestId && event.action === 'Approved request' && event.outcome === 'accepted').length, 1);
  assert.ok(audit.some(event => event.reference === bill.requestId && event.actor === actors.staff.localId &&
    event.action === 'Approved request' && event.outcome === 'denied' && Number.isFinite(Date.parse(event.at))));
  assert.ok(audit.every(event => event.actor !== actors.outsider.localId));
});

test('rejected expenses leave no record and a failed approval remains pending until a retry succeeds', async () => {
  const rejected = expense();
  assert.equal((await request(rejected, 'staff', postExpense)).status, 403);
  assert.equal((await request(submit('expenses', rejected), 'staff')).status, 200);
  assert.equal((await request(decide('reject', rejected.requestId), 'owner')).status, 400);
  assert.equal((await request(decide('reject', rejected.requestId, 'Already reimbursed'), 'owner')).status, 200);
  assert.equal((await request(decide('reject', rejected.requestId, 'Already reimbursed'), 'owner')).status, 200);
  assert.equal((await business.collection('expenses').doc(rejected.requestId).get()).exists, false);
  const rejectedAudit = (await audits.where('reference', '==', rejected.requestId).get()).docs.map(doc => doc.data()).filter(event => event.outcome === 'rejected');
  assert.equal(rejectedAudit.length, 1);
  assert.equal(rejectedAudit[0].actor, actors.owner.localId);
  assert.equal(rejectedAudit[0].detail, 'Already reimbursed');

  const approved = expense();
  assert.equal((await request(submit('expenses', approved), 'staff')).status, 200);
  const staff = business.collection('members').doc(actors.staff.localId);
  await staff.update({ status: 'revoked' });
  assert.equal((await request(decide('approve', approved.requestId), 'owner')).status, 403);
  assert.equal((await approvals.doc(approved.requestId).get()).get('status'), 'pending');
  assert.equal((await business.collection('expenses').doc(approved.requestId).get()).exists, false);
  await staff.update({ status: 'active' });
  assert.equal((await request(decide('approve', approved.requestId), 'owner')).status, 200);
  assert.equal((await business.collection('expenses').doc(approved.requestId).get()).get('amount'), 50);
  const policy = { action: 'policy', businessId, required: false };
  assert.equal((await request(policy, 'owner')).status, 200);
  assert.equal((await request(rejected, 'staff', postExpense)).status, 409);
  const direct = expense();
  assert.equal((await request(direct, 'staff', postExpense)).status, 200);
  assert.equal((await request(submit('expenses', direct), 'staff')).status, 409);
});
