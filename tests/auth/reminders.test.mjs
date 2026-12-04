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
const { GET, POST } = await import('../../app/api/reminders/route.ts');
const { GET: cron } = await import('../../app/api/reminders/cron/route.ts');
const { getFirebaseAdmin } = await import('../../lib/firebase/admin.ts');
const { manageReminders } = await import('../../lib/reminders/manage.ts');
const { runReminderQueue, scanWorkspaceReminders, reminderScheduleRef } = await import('../../lib/reminders/runner.ts');
const { scheduleDueAt } = await import('../../lib/recurring/schedule.ts');
const app = getFirebaseAdmin();
const db = getFirestore(app);
const business = db.collection('businesses').doc();
const actors = {};
const timeZone = 'Asia/Kolkata';
const now = scheduleDueAt('2026-12-04', timeZone);
const day = 86_400_000;
const preferences = { invoices: true, stock: true, leadDays: 2, timeZone };
const change = (prefs = preferences, target = business) => ({ action: 'save', businessId: target.id, preferences: prefs });
const owner = () => actors.owner.localId;
const headers = actor => ({ 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${actors[actor].idToken}` } : {}) });
const write = (payload, actor) => POST(new Request('http://localhost/api/reminders', {
  method: 'POST', headers: headers(actor), body: JSON.stringify(payload),
}));
const read = (actor, query = '') => GET(new Request(`http://localhost/api/reminders?businessId=${business.id}${query}`, { headers: headers(actor) }));
const source = (number, dueDate, extra = {}) => ({ type: 'sale_invoice', number, dueDate, grandTotal: 100, amountPaid: 25, status: 'partially_paid', ...extra });
const lowStock = { type: 'product', name: 'Widget', unit: 'PCS', currentStock: 2, lowStockAlertLimit: 2 };

before(async () => {
  const batch = db.batch();
  for (const [name, permissions] of [['owner'], ['sales', { sales: 'view' }], ['stock', { inventory: 'view' }],
    ['none', { reports: 'view' }], ['outsider']]) {
    const auth = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=synthetic`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `reminders-${name}@example.test`, password: 'Synthetic-Test-Only', returnSecureToken: true }),
    });
    assert.equal(auth.status, 200);
    actors[name] = await auth.json();
    if (name === 'owner') batch.set(business, { ownerId: owner() });
    if (permissions) batch.set(business.collection('members').doc(actors[name].localId), { status: 'active', permissions });
  }
  for (const [id, data] of [
    ['today', source('DUE', '2026-12-04T00:00:00.000Z')],
    ['soon', source('SOON', '2026-12-06')],
    ['old', source('OLD', '2026-12-01')],
    ['future', source('FUTURE', '2026-12-08')],
    ['paid', source('PAID', '2026-12-01', { status: 'paid', amountPaid: 100 })],
    ['credited', source('CREDITED', '2026-12-01', { returnedTotal: 75 })],
    ['cancelled', source('CANCELLED', '2026-12-01', { status: 'cancelled' })],
    ['draft', source('DRAFT', '2026-12-01', { status: 'draft' })],
    ['bad-date', source('INVALID', '2026-12-01-invalid-old-date', { amountPaid: 100 })],
    ['purchase', source('PURCHASE', '2026-12-04', { type: 'purchase_invoice' })],
  ]) batch.set(business.collection('transactions').doc(id), data);
  batch.set(business.collection('items').doc('widget'), lowStock);
  batch.set(business.collection('items').doc('service'), { ...lowStock, type: 'service' });
  await batch.commit();
});

after(async () => { await deleteApp(app); aliases.deregister(); });

test('workspace preferences and the local date drive reminders visible only to authorized staff', async () => {
  assert.equal((await read(null)).status, 401);
  assert.equal((await read('outsider')).status, 403);
  assert.equal((await read('none')).status, 403);
  assert.equal((await write(change(), 'sales')).status, 403);
  assert.equal((await write({ action: 'run', businessId: business.id }, 'stock')).status, 403);
  assert.equal((await write(change({ ...preferences, timeZone: 'Invalid/Zone' }), 'owner')).status, 400);
  assert.deepEqual((await (await read('owner')).json()).preferences, { ...preferences, invoices: false, stock: false, leadDays: 3 });
  await manageReminders(db, owner(), change(), now);
  assert.deepEqual(await runReminderQueue(db, now - 1), { checked: 0, delivered: 0, failed: 0, pending: 0 });

  const concurrent = await Promise.all([runReminderQueue(db, now), runReminderQueue(db, now)]);
  assert.equal(concurrent.reduce((sum, run) => sum + run.delivered, 0), 4);
  assert.equal((await reminderScheduleRef(business).get()).get('wakeAt'), now + day);
  const ownerInbox = await (await read('owner')).json();
  assert.deepEqual(ownerInbox.alerts.map(row => row.title).sort(), [
    'Due soon · Invoice SOON', 'Due today · Invoice DUE', 'Low stock · Widget', 'Overdue · Invoice OLD',
  ]);
  assert.ok(ownerInbox.alerts.some(row => row.sourceId === 'today' && row.detail.includes('₹75.00')));
  assert.equal(ownerInbox.history.filter(run => run.status === 'completed' && run.delivered === 4).length, 1);
  const sales = await (await read('sales')).json();
  assert.equal(sales.alerts.length, 3);
  assert.equal(sales.history, undefined);
  assert.equal(sales.preferences, undefined);
  const stock = await (await read('stock')).json();
  assert.deepEqual(stock.alerts.map(row => row.sourceId), ['widget']);
  assert.equal((await read('stock', `&after=${sales.alerts[0].id}`)).status, 400);
  await business.collection('members').doc(actors.stock.localId).update({ status: 'revoked' });
  assert.equal((await read('stock')).status, 403);
});

test('retries deduplicate each invoice stage and low-stock episode and respect disabled categories', async () => {
  const run = at => scanWorkspaceReminders(business, at, Date.now() + 40_000, owner());
  assert.deepEqual(await run(now), { status: 'completed', delivered: 0 });
  await business.collection('items').doc('widget').update({ currentStock: 9 });
  assert.deepEqual(await run(now + day), { status: 'completed', delivered: 1 });
  await business.collection('transactions').doc('soon').update({ amountPaid: 100, status: 'paid' });
  await business.collection('items').doc('widget').update({ currentStock: 0 });
  assert.deepEqual(await run(now + day), { status: 'completed', delivered: 1 });
  assert.deepEqual(await run(now + day), { status: 'completed', delivered: 0 });
  const alerts = (await business.collection('reminder_alerts').get()).docs.map(doc => doc.data());
  assert.equal(alerts.filter(row => row.sourceId === 'widget').length, 2);
  assert.deepEqual(alerts.filter(row => row.sourceId === 'today').map(row => row.title).sort(), ['Due today · Invoice DUE', 'Overdue · Invoice DUE']);
  await manageReminders(db, owner(), change({ ...preferences, invoices: false }), now + 2 * day);
  assert.deepEqual(await run(now + 2 * day), { status: 'completed', delivered: 0 });
  await manageReminders(db, owner(), change({ ...preferences, invoices: false, stock: false }), now + 2 * day);
  assert.deepEqual(await run(now + 2 * day), { status: 'disabled', delivered: 0 });
  assert.equal((await reminderScheduleRef(business).get()).get('wakeAt'), undefined);
});

test('failed delivery rolls back inbox writes, persists failure, and recovers after the retry delay', async () => {
  const target = db.collection('businesses').doc();
  await target.set({ ownerId: owner() });
  await target.collection('items').doc('widget').set(lowStock);
  await manageReminders(db, owner(), change({ ...preferences, invoices: false }, target), now);
  const run = db.runTransaction.bind(db);
  let injected = false;
  db.runTransaction = (callback, options) => run(tx => {
    const create = tx.create.bind(tx);
    tx.create = (ref, data) => {
      if (!injected && ref.parent.id === 'reminder_alerts') {
        injected = true;
        throw new Error('Synthetic inbox write failure');
      }
      return create(ref, data);
    };
    return callback(tx);
  }, options);
  try {
    assert.deepEqual(await runReminderQueue(db, now), { checked: 1, delivered: 0, failed: 1, pending: 0 });
    assert.equal(injected, true);
  } finally {
    delete db.runTransaction;
  }
  assert.equal((await target.collection('reminder_alerts').get()).size, 0);
  assert.equal((await target.collection('_reminderStock').get()).size, 0);
  assert.equal((await reminderScheduleRef(target).get()).get('wakeAt'), now + 3_600_000);
  assert.equal((await runReminderQueue(db, now + 3_599_999)).checked, 0);
  assert.deepEqual(await runReminderQueue(db, now + 3_600_000), { checked: 1, delivered: 1, failed: 0, pending: 0 });
  assert.deepEqual((await target.collection('reminder_runs').orderBy('finishedAt').get()).docs.map(doc => doc.get('status')), ['failed', 'completed']);
});

test('cron requires its production secret and processes multiple pages of workspaces and sources', async () => {
  const previous = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'reminders-emulator-secret';
  try {
    const at = now + 10 * day;
    for (let index = 0; index < 5; index++) {
      const target = db.collection('businesses').doc();
      await target.set({ ownerId: owner() });
      const batch = db.batch();
      for (let item = 0; item < (index ? 1 : 37); item++) {
        batch.set(target.collection('transactions').doc(), source(`PAGED-${item}`, '2026-12-04'));
      }
      await batch.commit();
      await manageReminders(db, owner(), change({ ...preferences, stock: false }, target), at);
    }
    assert.equal((await cron(new Request('http://localhost/api/reminders/cron'))).status, 401);
    assert.equal((await cron(new Request('http://localhost/api/reminders/cron', { headers: { Authorization: 'Bearer incorrect' } }))).status, 401);
    assert.deepEqual(await runReminderQueue(db, at), { checked: 6, delivered: 41, failed: 0, pending: 0 });
    const request = new Request('http://localhost/api/reminders/cron', { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } });
    assert.equal((await cron(request)).status, 200);
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
  }
});
