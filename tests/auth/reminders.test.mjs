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
const { POST: performanceReport } = await import('../../app/api/reports/performance/route.ts');
const { POST: monitor } = await import('../../app/api/inventory/monitor/route.ts');
const { returnCalendarDay } = await import('../../lib/transactions/returns.ts');
const { GET, POST } = await import('../../app/api/reminders/route.ts');
const { POST: collect } = await import('../../app/api/collections/route.ts');
const { GET: catchUp } = await import('../../app/api/reminders/catch-up/route.ts');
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

test('profitability pages combine same-day bills and expenses and recheck ownership', async () => {
  const shop = db.collection('businesses').doc();
  const call = (actor, after, days = 7, businessId = shop.id) => performanceReport(new Request('http://localhost/api/reports/performance', {
    method: 'POST', headers: headers(actor), body: JSON.stringify({ businessId, days, after }),
  }));
  await shop.set({ ownerId: owner() });
  assert.equal((await call()).status, 401);
  assert.equal((await call('none', undefined, 7, business.id)).status, 403);
  assert.equal((await call('owner', undefined, 100)).status, 400);
  const date = returnCalendarDay();
  for (let i = 0; i < 1001; i += 300) {
    const batch = db.batch();
    for (let n = i; n < Math.min(1001, i + 300); n++) batch.set(shop.collection('transactions').doc('b' + n), {
      type: 'sale_invoice', status: 'paid', date, partyName: 'Guest', partyId: 'id', customerPhone: 'private-phone',
      subTotal: 10, items: [{ itemId: 'x', name: 'Test', quantity: 2, purchasePrice: 3, netAmount: 10 }],
    });
    await batch.commit();
  }
  await shop.collection('expenses').doc('rent').set({ date, categoryName: 'Rent', amount: 22, notes: 'private-note' });
  const priorDate = new Date(Date.parse(date) - 8 * 86400000).toISOString();
  await shop.collection('expenses').doc('old-rent').set({ date: priorDate, categoryName: 'Rent', amount: 11 });
  const response = await call('owner');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  let page = await response.json();
  assert.ok(page.next);
  assert.equal((await call('outsider', page.next)).status, 403);
  let sales = 0, cost = 0, expenses = 0, priorExpenses = 0;
  for (let n = 0; n < 14; n++) {
    assert.doesNotMatch(JSON.stringify(page), /private-phone|private-note/);
    assert.equal(typeof page.priorStart, 'string');
    assert.equal(typeof page.prior.revenue, 'number');
    priorExpenses += page.prior.operating;
    sales += page.current.revenue;
    cost += page.current.cost;
    expenses += page.current.operating;
    if (!page.next) break;
    page = await (await call('owner', page.next)).json();
  }
  assert.deepEqual([sales, cost, expenses, priorExpenses], [1001000, 600600, 2200, 1100]);
});

test('stock activity requires both permissions and pages same-date invoices without party data', async () => {
  const call = (actor, businessId = business.id, after) => monitor(new Request('http://localhost/api/inventory/monitor', {
    method: 'POST', headers: headers(actor), body: JSON.stringify({ businessId, after }),
  }));
  assert.equal((await call()).status, 401);
  for (const role of ['sales', 'stock', 'outsider']) assert.equal((await call(role)).status, 403);
  const shop = db.collection('businesses').doc();
  let batch = db.batch();
  batch.set(shop, { ownerId: owner() });
  const yesterday = new Date(Date.parse(returnCalendarDay()) - 86400000).toISOString();
  for (let i = 0; i < 1003; i++) {
    if (i && i % 400 === 0) { await batch.commit(); batch = db.batch(); }
    batch.create(shop.collection('transactions').doc(), {
      type: 'sale_invoice', status: 'paid', date: yesterday, partyName: 'Confidential',
      items: [{ itemId: 'product', quantity: 1, rate: 999 }],
    });
  }
  await batch.commit();
  const response = await call('owner', shop.id);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  const first = await response.json();
  assert.doesNotMatch(JSON.stringify(first), /Confidential|rate/);
  assert.equal(first.entries[0][1].sold, 1000000000);
  assert.deepEqual(first.entries[0][1].daily, { 1: 1000000000 });
  const second = await (await call('owner', shop.id, first.next)).json();
  assert.equal(second.entries[0][1].sold, 3000000);
  assert.deepEqual(second.entries[0][1].daily, { 1: 3000000 });
  assert.equal(second.next, undefined);
});

test('planning requires purchase access and returns only remaining ordered stock', async () => {
  const shop = db.collection('businesses').doc();
  await shop.set({ ownerId: owner() });
  const member = shop.collection('members').doc(actors.stock.localId);
  await member.set({ status: 'active', permissions: { sales: 'view', inventory: 'view' } });
  const call = after => monitor(new Request('http://localhost/api/inventory/monitor', {
    method: 'POST', headers: headers('stock'), body: JSON.stringify({ businessId: shop.id, orders: true, after }),
  }));
  assert.equal((await call()).status, 403);
  await member.update({ 'permissions.purchases': 'view' });
  const batch = db.batch();
  for (let n = 0; n < 201; n++) batch.create(shop.collection('transactions').doc(), {
    type: 'purchase_order', status: 'partially_billed', dueDate: '2000-01-01', partyName: 'Private',
    items: [{ itemId: 'a', quantity: 2 }], orderReceivedUnits: [1500000],
  });
  await batch.commit();
  const first = await (await call()).json();
  assert.deepEqual(first.entries, [['a', { units: 100000000, overdue: 100000000, unknown: false }]]);
  assert.doesNotMatch(JSON.stringify(first), /Private/);
  const last = await (await call(first.next)).json();
  assert.equal(last.entries[0][1].units, 500000);
  await member.update({ status: 'inactive' });
  assert.equal((await call(first.next)).status, 403);
});

test('supplier comparisons check access on each page and expose only selected costs and timing', async () => {
  const shop = db.collection('businesses').doc();
  await shop.set({ ownerId: owner() });
  const member = shop.collection('members').doc(actors.stock.localId);
  await member.set({ status: 'active', permissions: { sales: 'view', inventory: 'view', purchases: 'view' } });
  const call = (after, products = ['widget']) => monitor(new Request('http://localhost/api/inventory/monitor', {
    method: 'POST', headers: headers('stock'), body: JSON.stringify({ businessId: shop.id, products, after }),
  }));
  assert.equal((await call()).status, 403);
  await member.update({ 'permissions.parties': 'view' });
  assert.equal((await call(undefined, [])).status, 400);
  let batch = db.batch();
  const line = { itemId: 'widget', quantity: 2, unit: 'PCS', rate: 15, discount: 1, taxRate: 0, netAmount: 29 };
  const date = returnCalendarDay();
  for (let i = 0; i < 1001; i++) {
    if (i && i % 400 === 0) { await batch.commit(); batch = db.batch(); }
    batch.create(shop.collection('transactions').doc(), {
      type: 'purchase_invoice', date, status: 'paid', partyId: 'vendor', partyName: 'Sensitive',
      items: [line, { ...line, itemId: 'unrelated' }],
    });
  }
  await batch.commit();
  const first = await (await call()).json();
  assert.equal(first.prices.length, 1000);
  assert.equal(first.prices[0].net, 2900);
  assert.doesNotMatch(JSON.stringify(first), /Sensitive|unrelated/);
  assert.equal((await (await call(first.next)).json()).prices.length, 1);
  await member.update({ 'permissions.purchases': 'none' });
  assert.equal((await call(first.next)).status, 403);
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
    const response = await cron(request);
    assert.equal(response.status, 200);
    assert.equal(typeof (await response.json()).sourceReads, 'number');
    const job = db.doc('_jobStatus/reminders');
    const runId = (await job.get()).get('runId');
    assert.equal((await catchUp(new Request('http://localhost/api/reminders/catch-up'))).status, 401);
    assert.equal((await catchUp(request)).status, 204);
    assert.equal((await job.get()).get('runId'), runId);
    await job.update({ state: 'failed', 'counts.backlog': true });
    const results = await Promise.all([catchUp(request), catchUp(request)]);
    assert.equal(results.filter(r => r.status === 200).length, 1);
    assert.ok(results.every(r => [200, 204, 409].includes(r.status)));
    assert.equal((await job.get()).get('state'), 'ok');
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
  }
});

test('collections page, permissions, revalidation and conflicting promises', async () => {
  const workspace = db.collection('businesses').doc();
  const setup = db.batch();
  setup.set(workspace, { ownerId: owner(), name: 'Test shop' });
  setup.set(workspace.collection('members').doc(actors.sales.localId), { status: 'active', permissions: { sales: 'view' } });
  const invoices = workspace.collection('transactions');
  for (let i = 0; i < 52; i++) setup.set(invoices.doc('sale' + i),
    source('INV' + i, '2020-12-01', { grandTotal: 100 + i, date: '2020-11-30', returnedTotal: 10 }));
  setup.set(invoices.doc('paid'), source('PAID', '2020-01-01', { status: 'paid', amountPaid: 100 }));
  setup.set(invoices.doc('undated'), source('NONE', '', { date: '2020-11-30' }));
  await setup.commit();
  const send = (data, actor = 'owner') => collect(new Request('http://localhost/api/collections', {
    method: 'POST', headers: headers(actor), body: JSON.stringify({ businessId: workspace.id, ...data }),
  }));
  const list = { action: 'list', filter: 'ready' };
  assert.equal((await send(list, null)).status, 401);
  assert.equal((await send(list, 'outsider')).status, 403);
  let page;
  for (let i = 0; i < 8; i++) {
    const res = await send(list, 'sales');
    assert.equal(res.status, 200);
    page = await res.json();
    if (!page.indexing) break;
  }
  assert.equal(page.rows.length, 20);
  assert.equal(page.rows[0].id, 'sale51');
  assert.equal(page.rows[0].paise, 11600);
  const second = await (await send({ ...list, after: page.after })).json();
  assert.equal(second.rows[0].id, 'sale31');
  assert.equal((await (await send({ ...list, filter: 'undated' })).json()).rows.length, 1);
  const review = { action: 'review', invoiceId: 'sale51', paise: 11600, version: 0 };
  const log = { ...review, action: 'log', outcome: 'promised', next: '2099-01-01' };
  assert.equal((await send(log, 'sales')).status, 403);
  assert.equal((await send(review, 'sales')).status, 403);
  assert.equal((await send({ ...log, next: '2000-01-01' })).status, 400);
  assert.match((await (await send(review)).json()).message, /116\.00/);
  assert.deepEqual((await Promise.all([send(log), send(log)])).map(r => r.status).sort(), [200, 409]);
  assert.equal((await send(review)).status, 409);
  for (const filter of ['later', 'promises']) {
    const result = await (await send({ ...list, filter })).json();
    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].follow.version, 1);
  }
  assert.equal((await (await send(list)).json()).rows[0].id, 'sale50');
  assert.equal((await (await send({ ...review, version: 1 })).json()).history.length, 1);
  // A restored workspace retains the log but rebuilds the derived queue.
  await workspace.collection('_salesTotals').doc('collections').delete();
  await workspace.collection('_salesIndex').doc('sale51').update({ follow: null, promiseKey: '', collect: '' });
  const restored = await (await send({ ...list, filter: 'promises' })).json();
  assert.equal(restored.rows[0].id, 'sale51');
  assert.equal(restored.rows[0].follow.version, 1);
  await invoices.doc('sale51').update({ amountPaid: 50 });
  assert.equal((await send({ ...review, version: 1 })).status, 409);
  assert.equal((await send({ ...log, version: 1 })).status, 409);
});
