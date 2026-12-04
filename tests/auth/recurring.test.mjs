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
const { POST } = await import('../../app/api/recurring/route.ts');
const { GET } = await import('../../app/api/recurring/cron/route.ts');
const { getFirebaseAdmin } = await import('../../lib/firebase/admin.ts');
const { manageRecurringSchedule, runRecurringQueue } = await import('../../lib/recurring/manage.ts');
const { scheduleDueAt, scheduleDay } = await import('../../lib/recurring/schedule.ts');
const app = getFirebaseAdmin();
const db = getFirestore(app);
const workspace = db.collection('businesses').doc();
const item = workspace.collection('items').doc('stocked');
const actors = {};

before(async () => {
  const batch = db.batch();
  for (const [name, permissions] of [['owner'], ['sales', { sales: 'edit' }], ['expenses', { expenses: 'edit' }],
    ['viewer', { sales: 'view', expenses: 'view' }], ['outsider']]) {
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=synthetic`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `recurring-${name}@example.test`, password: 'Synthetic-Test-Only', returnSecureToken: true }),
    });
    assert.equal(response.status, 200);
    const { idToken, localId } = await response.json();
    actors[name] = { idToken, uid: localId };
    if (name === 'owner') batch.set(workspace, { ownerId: localId });
    else if (permissions) batch.set(workspace.collection('members').doc(localId), { status: 'active', permissions });
  }
  batch.set(item, { type: 'product', name: 'Widget', currentStock: 2, purchasePrice: 20 });
  batch.set(workspace.collection('parties').doc('customer'), { name: 'Customer', type: 'customer' });
  batch.set(workspace.collection('transactions').doc('invoice'), {
    type: 'sale_invoice', status: 'paid', date: '2025-12-01T00:00:00.000Z', dueDate: '2025-12-06T00:00:00.000Z',
    number: 'ORIGINAL', partyId: 'customer', partyName: 'Customer', amountPaid: 118, grandTotal: 118,
    items: [{ itemId: item.id, quantity: 2, rate: 50, discount: 0, taxRate: 18 }],
  });
  batch.set(workspace.collection('expenseCategories').doc('rent'), { name: 'Rent' });
  batch.set(workspace.collection('expenses').doc('expense'), {
    categoryId: 'rent', categoryName: 'Rent', amount: 95.25, paymentMethod: 'bank', notes: 'Workspace rent',
  });
  batch.set(workspace.collection('expenses').doc('loss'), { categoryId: 'rent', amount: 100, isInventoryLoss: true, paymentMethod: 'cash' });
  await batch.commit();
});

after(async () => { await deleteApp(app); aliases.deregister(); });

const day = '2026-01-31';
const zone = 'Asia/Kolkata';
const scope = (kind, scheduleId = randomUUID()) => ({ kind, scheduleId, businessId: workspace.id });
const create = (target, sourceId) => ({ ...target, action: 'create', sourceId, label: 'Recurring agreement', startDate: day, timeZone: zone, frequency: 'monthly' });
const send = (payload, actor) => POST(new Request('http://localhost/api/recurring', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${actors[actor].idToken}` } : {}) },
  body: JSON.stringify(payload),
}));

test('runs a scheduled invoice once, rolls back stock failure, recovers and stops future cancelled periods', async () => {
  const target = scope('sales');
  const ref = workspace.collection('recurring_schedules').doc(target.scheduleId);
  const input = create(target, 'invoice');
  for (const [actor, status] of [[null, 401], ['viewer', 403], ['expenses', 403], ['outsider', 403]]) assert.equal((await send(input, actor)).status, status);
  const firstDue = scheduleDueAt(day, zone);
  const { uid } = actors.sales;
  await manageRecurringSchedule(db, uid, input, firstDue - 1);
  await manageRecurringSchedule(db, uid, input, firstDue + 86_400_000);
  await assert.rejects(() => manageRecurringSchedule(db, uid, { ...input, label: 'Changed' }, firstDue), /already used/);
  assert.equal((await runRecurringQueue(db, firstDue - 1)).generated, 0);
  const concurrent = await Promise.all([runRecurringQueue(db, firstDue), runRecurringQueue(db, firstDue)]);
  assert.equal(concurrent.reduce((sum, result) => sum + result.generated, 0), 1);
  const first = (await ref.get()).data();
  assert.equal(first.nextDate, '2026-02-28');
  const invoice = (await workspace.collection('transactions').doc(first.lastRun.recordId).get()).data();
  assert.equal(invoice.recurringScheduleId, ref.id);
  assert.equal(invoice.date, '2026-01-31T00:00:00.000Z');
  assert.equal(invoice.dueDate, '2026-02-05T00:00:00.000Z');
  assert.equal(invoice.amountPaid, 0);
  assert.equal(invoice.status, 'unpaid');
  assert.equal((await item.get()).get('currentStock'), 0);

  const nextDue = scheduleDueAt(first.nextDate, zone);
  const failed = await runRecurringQueue(db, nextDue);
  assert.equal(failed.failed, 1);
  assert.equal((await ref.get()).get('nextDate'), '2026-02-28');
  assert.match((await ref.get()).get('lastError'), /stock/i);
  assert.equal((await workspace.collection('transactions').get()).size, 2);
  assert.equal((await runRecurringQueue(db, nextDue + 1000)).checked, 0);
  await item.update({ currentStock: 2 });
  assert.deepEqual(await manageRecurringSchedule(db, actors.owner.uid, { ...target, action: 'run' }, nextDue), { generated: 1 });
  assert.deepEqual(await manageRecurringSchedule(db, uid, { ...target, action: 'run' }, nextDue), { generated: 0 });
  assert.equal((await ref.get()).get('nextDate'), '2026-03-31');
  assert.equal((await ref.get()).get('lastError'), undefined);
  await manageRecurringSchedule(db, uid, { ...target, action: 'cancel' }, nextDue);
  assert.equal((await ref.get()).get('nextRunAt'), undefined);
  assert.equal((await runRecurringQueue(db, scheduleDueAt('2026-03-31', zone))).generated, 0);
  assert.equal((await workspace.collection('stock_adjustments').get()).size, 2);
  assert.equal((await workspace.collection('transactions').get()).size, 3);
});

test('expense schedules honor a different time zone and stop posting when the creator loses edit access', async () => {
  const target = scope('expenses');
  const timeZone = 'America/Los_Angeles';
  const due = scheduleDueAt(day, timeZone);
  const { uid } = actors.expenses;
  const input = { ...create(target, 'expense'), frequency: 'weekly', timeZone };
  const ref = workspace.collection('recurring_schedules').doc(target.scheduleId);
  await assert.rejects(() => manageRecurringSchedule(db, uid, { ...input, sourceId: 'loss' }, due - 1000), /supported payment method/);
  await manageRecurringSchedule(db, uid, input, due - 1000);
  assert.equal((await runRecurringQueue(db, due - 1)).generated, 0);
  assert.equal((await runRecurringQueue(db, due)).generated, 1);
  const saved = (await ref.get()).data();
  assert.equal(saved.nextDate, '2026-02-07');
  const generated = (await workspace.collection('expenses').doc(saved.lastRun.recordId).get()).data();
  assert.equal(generated.recurringScheduleId, ref.id);
  assert.equal(generated.date, '2026-01-31T00:00:00.000Z');
  assert.equal(generated.amount, 95.25);
  assert.equal(generated.paymentMethod, 'bank');
  assert.deepEqual(await manageRecurringSchedule(db, uid, { ...target, action: 'run' }, due), { generated: 0 });
  await workspace.collection('members').doc(uid).update({ status: 'revoked' });
  const deadline = scheduleDueAt(saved.nextDate, timeZone);
  assert.equal((await runRecurringQueue(db, deadline)).failed, 1);
  assert.equal((await ref.get()).get('nextDate'), saved.nextDate);
  assert.equal((await workspace.collection('expenses').get()).size, 3);
  await manageRecurringSchedule(db, actors.owner.uid, { ...target, action: 'cancel' }, deadline);
});

test('the cron route rejects missing and invalid credentials and drains multiple pages of due schedules', async () => {
  const previous = process.env.CRON_SECRET;
  try {
    const endpoint = 'http://localhost/api/recurring/cron';
    delete process.env.CRON_SECRET;
    assert.equal((await GET(new Request(endpoint))).status, 503);
    process.env.CRON_SECRET = 'synthetic-cron-secret-only-for-local-fixtures';
    assert.equal((await GET(new Request(endpoint, { headers: { Authorization: 'Bearer not-the-secret' } }))).status, 401);
    const targets = Array.from({ length: 5 }, () => scope('expenses'));
    const localDay = scheduleDay(Date.now(), zone);
    for (const target of targets) {
      const result = await send({ ...create(target, 'expense'), startDate: localDay }, 'owner');
      assert.equal(result.status, 200, await result.clone().text());
    }
    const invoke = () => GET(new Request(endpoint, { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } }));
    const generated = await invoke();
    assert.equal(generated.status, 200, await generated.clone().text());
    assert.equal((await generated.json()).generated, targets.length);
    assert.equal((await (await invoke()).json()).generated, 0);
    for (const target of targets) {
      assert.equal((await workspace.collection('recurring_schedules').doc(target.scheduleId).get()).get('lastRun.date'), localDay);
    }
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
  }
});
