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
const { POST } = await import('../../app/api/expenses/route.ts');
const { getFirebaseAdmin } = await import('../../lib/firebase/admin.ts');
const app = getFirebaseAdmin();
const db = getFirestore(app);
const users = {};
let business, expenses, item, movements;

before(async () => {
  for (const key of ['owner', 'editor', 'viewer', 'stock-only', 'revoked', 'outsider']) {
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=synthetic`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `expense-${key}@example.test`, password: 'Only-For-The-Auth-Emulator', returnSecureToken: true }),
    });
    assert.equal(response.status, 200);
    users[key] = await response.json();
  }
});

beforeEach(async () => {
  business = db.collection('businesses').doc();
  expenses = business.collection('expenses');
  movements = business.collection('stock_adjustments');
  item = business.collection('items').doc('product');
  const batch = db.batch();
  batch.set(business, { ownerId: users.owner.localId });
  for (const [key, permissions] of [
    ['editor', { expenses: 'edit', inventory: 'view' }],
    ['viewer', { expenses: 'view', inventory: 'view' }],
    ['stock-only', { expenses: 'view', inventory: 'edit' }],
    ['revoked', { expenses: 'edit', inventory: 'edit' }],
  ]) batch.set(business.collection('members').doc(users[key].localId), { status: key === 'revoked' ? 'revoked' : 'active', permissions });
  batch.set(item, { type: 'product', name: 'Sample stock', purchasePrice: 22.25, currentStock: 10,
    stockByGodown: [{ godownId: 'north', quantity: 8 }] });
  batch.set(business.collection('items').doc('service'), { type: 'service', name: 'Delivery', purchasePrice: 10 });
  batch.set(business.collection('godowns').doc('north'), { name: 'North' });
  batch.set(business.collection('expenseCategories').doc('rent'), { name: 'Rent', type: 'indirect' });
  batch.set(business.collection('expenseCategories').doc('loss'), { name: 'Inventory Loss', type: 'direct' });
  await batch.commit();
});
after(async () => { await deleteApp(app); resolver.deregister(); });

const normal = (overrides = {}) => ({
  businessId: business.id, action: 'record', requestId: randomUUID(), categoryId: 'rent',
  date: '2026-12-02', amount: 50.25, paymentMethod: 'upi', notes: 'Expense fixture', ...overrides,
});
const loss = (overrides = {}) => normal({
  categoryId: 'loss', amount: undefined, paymentMethod: undefined,
  loss: { itemId: item.id, godownId: 'north', quantity: 2.5 }, ...overrides,
});
const remove = (...expenseIds) => ({ businessId: business.id, action: 'remove', expenseIds });
const post = (payload, actor = 'owner') => POST(new Request('http://localhost/api/expenses', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${users[actor].idToken}` } : {}) },
  body: JSON.stringify(payload),
}));

test('an ordinary expense validates the category, posts once, and can be removed by an expense editor', async () => {
  for (const [actor, status] of [[null, 401], ['viewer', 403], ['stock-only', 403], ['revoked', 403], ['outsider', 403]]) {
    assert.equal((await post(normal(), actor)).status, status);
  }
  for (const bad of [normal({ categoryId: 'unknown' }), normal({ categoryId: 'loss' }), normal({ amount: 12.123 })]) {
    assert.equal((await post(bad, 'editor')).status, 400);
  }
  const payload = normal();
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await post(payload, 'editor');
    assert.equal(response.status, 200, await response.clone().text());
    const { expense } = await response.json();
    assert.equal(expense.categoryName, 'Rent');
    assert.equal(expense.amount, 50.25);
  }
  assert.equal((await expenses.get()).size, 1);
  assert.equal((await item.get()).get('currentStock'), 10);
  assert.equal((await post(remove(payload.requestId), 'viewer')).status, 403);
  assert.equal((await post(remove(payload.requestId), 'editor')).status, 200);
  assert.equal((await expenses.get()).size, 0);
  assert.equal((await post(payload, 'editor')).status, 409);
});

test('loss price and location are derived on the server and repeated removal reverses stock once', async () => {
  assert.equal((await post(loss(), 'editor')).status, 403);
  const payload = loss({ amount: 1, paymentMethod: 'cash' });
  const replies = await Promise.all([post(payload), post(payload)]);
  for (const reply of replies) {
    assert.equal(reply.status, 200, await reply.clone().text());
    const { expense } = await reply.json();
    assert.equal(expense.amount, 55.63);
    assert.equal(expense.paymentMethod, 'inventory_loss');
    assert.equal(expense.lostGodownId, 'north');
  }
  assert.equal((await item.get()).get('currentStock'), 7.5);
  assert.equal((await item.get()).get('stockByGodown')[0].quantity, 5.5);
  assert.equal((await movements.get()).size, 1);
  assert.equal((await post(remove(payload.requestId), 'editor')).status, 403);
  assert.equal((await expenses.get()).size, 1);
  assert.equal((await item.get()).get('currentStock'), 7.5);
  const removals = await Promise.all([post(remove(payload.requestId)), post(remove(payload.requestId))]);
  assert.deepEqual(removals.map(response => response.status), [200, 200]);
  assert.equal((await expenses.get()).size, 0);
  assert.equal((await item.get()).get('currentStock'), 10);
  assert.equal((await item.get()).get('stockByGodown')[0].quantity, 8);
  assert.equal((await movements.get()).size, 2);
});

test('invalid losses leave expenses and stock untouched and competing losses cannot overdraw', async () => {
  for (const plan of [
    { itemId: 'service', godownId: '', quantity: 1 },
    { itemId: item.id, godownId: '', quantity: 2.5 },
    { itemId: item.id, godownId: 'missing', quantity: 1 },
  ]) assert.equal((await post(loss({ loss: plan }))).status, 409);
  assert.equal((await expenses.get()).size, 0);
  const requests = [loss(), loss()].map(value => ({ ...value, loss: { ...value.loss, quantity: 5 } }));
  const results = await Promise.all(requests.map(value => post(value)));
  assert.deepEqual(results.map(response => response.status).sort(), [200, 409]);
  assert.equal((await movements.get()).size, 1);
  assert.equal((await expenses.get()).size, 1);
  assert.equal((await item.get()).get('currentStock'), 5);
});

test('a stock adjustment collision rolls back expense creation and the same request can retry', async () => {
  const payload = loss();
  const collision = movements.doc(`expense-${payload.requestId}-loss`);
  await collision.create({ synthetic: true });
  assert.equal((await post(payload)).status, 503);
  assert.equal((await expenses.get()).size, 0);
  assert.equal((await item.get()).get('currentStock'), 10);
  assert.equal((await business.collection('_expenseRequests').doc(payload.requestId).get()).exists, false);
  await collision.delete();
  assert.equal((await post(payload)).status, 200);
  assert.equal((await item.get()).get('currentStock'), 7.5);
  assert.equal((await expenses.get()).size, 1);
});

test('bulk removal checks all records first and restores multiple losses on the same item atomically', async () => {
  const rent = normal();
  const first = loss();
  const second = loss();
  for (const entry of [rent, first, second]) assert.equal((await post(entry)).status, 200);
  const payload = remove(rent.requestId, first.requestId, second.requestId);
  assert.equal((await post(payload, 'editor')).status, 403);
  const collision = movements.doc(`expense-${second.requestId}-restore`);
  await collision.create({ synthetic: true });
  assert.equal((await post(payload)).status, 503);
  assert.equal((await expenses.get()).size, 3);
  assert.equal((await item.get()).get('currentStock'), 5);
  await collision.delete();
  assert.equal((await post(payload)).status, 200);
  assert.equal((await expenses.get()).size, 0);
  assert.equal((await item.get()).get('currentStock'), 10);
  assert.equal((await movements.get()).size, 4);
});

test('a legacy loss stays intact when its deduction is unverified', async () => {
  await expenses.doc('legacy').create({ isInventoryLoss: true, lostItemId: item.id, lostQuantity: 1 });
  const response = await post(remove('legacy'));
  assert.equal(response.status, 409);
  assert.match(await response.text(), /no verified stock movement/);
  assert.equal((await expenses.doc('legacy').get()).exists, true);
  assert.equal((await item.get()).get('currentStock'), 10);
});
