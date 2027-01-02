import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { before, after, test } from 'node:test';
import { deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

for (const key of ['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST']) assert.match(process.env[key] ?? '', /^127\.0\.0\.1:\d+$/);
process.env.FIREBASE_PROJECT_ID = 'demo-udyammitra-auth-test';
const aliases = registerHooks({ resolve(name, context, next) {
  return next(name.startsWith('@/') ? new URL(`../../${name.slice(2)}.ts`, import.meta.url).href : name, context);
} });

const { POST } = await import('../../app/api/briefing/route.ts');
const { getFirebaseAdmin } = await import('../../lib/firebase/admin.ts');
const { briefingSettings, deliverBriefing, briefingId } = await import('../../lib/reminders/briefingRunner.ts');
const { runReminderQueue } = await import('../../lib/reminders/runner.ts');
const { prepareRestoredDocument } = await import('../../lib/workspace/backup.ts');
const { briefingDay } = await import('../../lib/reminders/briefing.ts');
const { addCalendarDays } = await import('../../lib/recurring/schedule.ts');
const app = getFirebaseAdmin();
const db = getFirestore(app);
const shop = db.collection('businesses').doc();
const ref = shop.collection('_reminderSchedules').doc(briefingId);
let owner, staff;
async function signUp() {
  const response = await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=synthetic', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: crypto.randomUUID() + '@example.test', password: 'Synthetic-Test-Only', returnSecureToken: true }),
  });
  assert.equal(response.status, 200);
  return response.json();
}
const call = (user, action, day) => POST(new Request('http://localhost/api/briefing', {
  method: 'POST', headers: user ? { Authorization: 'Bearer ' + user.idToken } : {},
  body: JSON.stringify({ businessId: shop.id, action, day }),
}));
before(async () => {
  owner = await signUp();
  staff = await signUp();
  await shop.set({ ownerId: owner.localId });
  await shop.collection('members').doc(staff.localId).set({ status: 'active', permissions: { sales: 'edit', reports: 'view' } });
});
after(async () => { await ref.delete(); aliases.deregister(); await deleteApp(app); });

test('briefing is opt-in, owner-only, ignores private fields and deduplicates concurrent delivery', async () => {
  assert.equal((await call(null, 'inbox')).status, 401);
  for (const action of ['inbox', 'enable', 'disable']) assert.equal((await call(staff, action)).status, 403);
  assert.equal((await call(owner, 'read')).status, 400);
  assert.equal((await (await call(owner, 'inbox')).json()).enabled, false);
  const today = briefingDay(Date.now()), yesterday = addCalendarDays(today, -1);
  const batch = db.batch();
  for (let i = 0; i < 301; i++) batch.set(shop.collection('transactions').doc('sale' + i), {
    type: 'sale_invoice', status: 'partially_paid', date: yesterday, dueDate: today, subTotal: 100, discountTotal: 10,
    grandTotal: 100, amountPaid: 40, returnedTotal: 10, partyName: 'private-customer', notes: 'private-note',
  });
  batch.set(shop.collection('transactions').doc('missing-header'), {
    type: 'sale_invoice', status: 'paid', date: yesterday, grandTotal: 11.8, taxAmountTotal: 1.8,
    items: [{ netAmount: 10, name: 'private-line' }],
  });
  for (const itemId of ['', 'tracked']) batch.set(shop.collection('transactions').doc('legacy' + itemId), {
    type: 'purchase_invoice', status: 'unpaid', dueDate: today, category: 'Scanned Receipt',
    amountPaid: 0, grandTotal: 30, items: [{ itemId }],
  });
  batch.set(shop.collection('expenses').doc('rent'), { date: yesterday, amount: 20 });
  batch.set(shop.collection('items').doc('stock'), { batchExpiry: today, currentStock: 1, type: 'product' });
  await batch.commit();
  const calls = await Promise.all([call(owner, 'enable'), call(owner, 'enable')]);
  assert.ok(calls.every(r => r.status === 200));
  const result = await call(owner, 'inbox');
  assert.match(result.headers.get('cache-control'), /no-store/);
  const { editions } = await result.json();
  assert.equal(editions.length, 1);
  const [edition] = editions;
  assert.equal(edition.day, today);
  assert.equal(edition.sales, 301 * 9000 + 1000);
  assert.equal(edition.review, 0);
  assert.equal(edition.due, 301 * 5000);
  assert.equal(edition.expenses, 2000);
  assert.equal(edition.bills, 3000);
  assert.equal(edition.expiring, 1);
  assert.doesNotMatch(JSON.stringify(edition), /private-/);
  assert.equal((await call(staff, 'read', today)).status, 403);
  for (let i = 0; i < 2; i++) assert.ok((await (await call(owner, 'read', today)).json()).editions[0].read);
  assert.equal((await call(owner, 'disable')).status, 200);
  assert.equal((await ref.get()).exists, false);
});

test('daily queue resumes work, rotates seven editions, respects ownership and disarms restores', async () => {
  const now = Date.parse('2026-01-01T21:00:00Z');
  await briefingSettings(shop, owner.localId, 'enable', undefined, now);
  assert.equal((await deliverBriefing(shop, now, Date.now())).status, 'pending');
  assert.equal((await ref.get()).get('editions').length, 0);
  await runReminderQueue(db, now);
  assert.equal((await ref.get()).get('editions').length, 1);
  for (let i = 1; i <= 7; i++) {
    const result = await deliverBriefing(shop, now + i * 86400000, Date.now() + 30000);
    assert.equal(result.delivered, 1);
  }
  const data = (await ref.get()).data();
  assert.equal(data.editions.length, 7);
  assert.equal(data.editions[0].day, '2026-01-09');
  assert.deepEqual(prepareRestoredDocument('_reminderSchedules/' + briefingId, data, 'other', owner.localId, ''), { enabled: false });
  await shop.update({ ownerId: staff.localId });
  assert.equal((await call(owner, 'inbox')).status, 403);
  assert.equal((await (await call(staff, 'inbox')).json()).enabled, false);
  await deliverBriefing(shop, now + 8 * 86400000, Date.now() + 30000);
  assert.equal((await ref.get()).exists, false);
});
