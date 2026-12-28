import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { before, after, test } from 'node:test';
import { deleteApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { read, utils } from 'xlsx';

for (const key of ['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST']) {
  assert.match(process.env[key] ?? '', /^127\.0\.0\.1:\d+$/);
}
process.env.FIREBASE_PROJECT_ID = 'demo-udyammitra-auth-test';
process.env.WORKSPACE_BACKUP_SECRET = 'test-only-synthetic-workspace-backup-key';
const aliases = registerHooks({ resolve(name, context, next) {
  if (name === 'next/server') return next('next/server.js', context);
  return next(name.startsWith('@/') ? new URL(`../../${name.slice(2)}.ts`, import.meta.url).href : name, context);
} });
const { GET, POST } = await import('../../app/api/workspace-data/route.ts');
const { POST: recovery } = await import('../../app/api/recovery/route.ts');
const { GET: recoveryCron } = await import('../../app/api/recovery/cron/route.ts');
const { GET: cron } = await import('../../app/api/workspace-data/cron/route.ts');
const { getFirebaseAdmin } = await import('../../lib/firebase/admin.ts');
const { manageAccountantExports, runAccountantQueue } = await import('../../lib/workspace/accountantExports.ts');
const { createWorkspaceBackup, restoreWorkspaceBackup } = await import('../../lib/workspace/backup.ts');
const { verifyWorkspaceBackup } = await import('../../lib/workspace/backupCodec.ts');
const { downloadExpenseReceipt, uploadExpenseReceipt } = await import('../../lib/expenses/saveReceipt.ts');
const { receiptBucket } = await import('../../lib/expenses/receiptStorage.ts');
const { scheduleDueAt } = await import('../../lib/recurring/schedule.ts');
const { buildPartyLedger } = await import('../../lib/parties/ledger.ts');
const app = getFirebaseAdmin();
const db = getFirestore(app);
const workspace = db.collection('businesses').doc();
const actors = {};
const zone = 'Asia/Kolkata';
const now = scheduleDueAt('2026-12-01', zone);
const receiptBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
let receipt;
const party = { name: 'Customer', type: 'customer', openingBalance: 0, currentBalance: -78 };
const invoice = { number: 'BOOK-001', type: 'sale_invoice', status: 'partially_paid', partyId: 'customer',
  partyName: 'Customer', date: '2026-11-20', grandTotal: 118, subTotal: 100, taxAmountTotal: 18, amountPaid: 40,
  items: [{ itemId: 'widget', quantity: 1, purchasePrice: 35, totalAmount: 118 }] };
const payment = { type: 'payment_in', status: 'paid', partyId: 'customer', partyName: 'Customer',
  date: '2026-11-21', grandTotal: 40, amountPaid: 40, linkedInvoiceId: 'invoice', bankAccountId: 'bank' };
const nextMonthPayment = { ...payment, partyId: 'walk-in', linkedInvoiceId: null, grandTotal: 15,
  date: '2026-11-30T19:00:00.000Z', paymentSource: 'collection' };

before(async () => {
  for (const name of ['owner', 'staff', 'outsider']) {
    const auth = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=synthetic`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `workspace-data-${name}@example.test`, password: 'Synthetic-Test-Only', returnSecureToken: true }),
    });
    assert.equal(auth.status, 200);
    actors[name] = await auth.json();
  }
  const batch = db.batch();
  batch.set(workspace, { ownerId: actors.owner.localId, name: 'Recovery Traders', createdAt: new Timestamp(1_700_000_000, 700),
    industry: 'retail' });
  batch.set(db.collection('users').doc(actors.owner.localId), { name: 'Owner', currentBusinessId: workspace.id,
    businesses: [{ businessId: workspace.id, role: 'owner' }] });
  batch.set(workspace.collection('members').doc(actors.staff.localId), { status: 'active', permissions: { reports: 'view' } });
  batch.set(workspace.collection('invites').doc('staff-invite'), { status: 'pending' });
  for (const [path, data] of [
    ['parties/customer', party],
    ['items/widget', { type: 'product', name: 'Widget', purchasePrice: 35, currentStock: 8, stockByGodown: [{ godownId: 'main', quantity: 8 }] }],
    ['godowns/main', { name: 'Main' }],
    ['transactions/invoice', invoice], ['transactions/payment', payment],
    ['transactions/next-month-payment', nextMonthPayment],
    ['transactions/new-month', { ...invoice, number: 'OUTSIDE-MONTH', date: '2026-12-01' }],
    ['expenseCategories/rent', { name: 'Rent' }],
    ['expenses/rent-record', { date: '2026-11-20', amount: 20, paymentMethod: 'cash', categoryId: 'rent', categoryName: 'Rent' }],
    ['bank_accounts/bank', { accountName: 'Bank', type: 'bank', openingBalance: 100, currentBalance: 140 }],
    ['bank_accounts/bank/statements/november', { openingPaise: 10_000, closingPaise: 14_000, importedAt: new Timestamp(1_785_000_000, 700_000) }],
    ['bank_accounts/bank/statement_rows/deposit', { statementId: 'november', match: { recordId: 'payment' } }],
    ['_bankMatches/payment-payment', { accountId: 'bank', rowId: 'deposit' }],
    ['recurring_schedules/monthly-sale', { status: 'active', kind: 'sales', sourceId: 'invoice', nextRunAt: now + 1e12 }],
    ['business_approvals/pending', { status: 'pending', submission: { input: { businessId: workspace.id } } }],
  ]) batch.set(db.doc(`${workspace.path}/${path}`), data);
  batch.set(db.collection('report_snapshots').doc('workspace-data-report'), { businessId: workspace.id,
    createdBy: actors.owner.localId, name: 'Sample report', shareId: 'old-public-link' });
  await batch.commit();
  receipt = await uploadExpenseReceipt(db, receiptBucket(app), actors.owner.localId,
    { businessId: workspace.id, expenseId: 'rent-record' }, { name: 'receipt.pdf', size: receiptBytes.length, contentType: 'application/pdf' }, receiptBytes);
});
after(async () => { await deleteApp(app); aliases.deregister(); });

const headers = actor => ({ 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${actors[actor].idToken}` } : {}) });
const request = (actor, query = '', body) => new Request(`http://localhost/api/workspace-data?businessId=${workspace.id}${query}`, {
  headers: headers(actor), ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
});

test('monthly scheduling produces one private workbook for the closed local period', async () => {
  const input = { action: 'save', businessId: workspace.id, timeZone: zone, enabled: true };
  assert.equal((await GET(request(null))).status, 401);
  assert.equal((await POST(request('staff', '', input))).status, 403);
  assert.equal((await GET(request('outsider'))).status, 403);
  const set = await manageAccountantExports(db, actors.owner.localId, input, now);
  assert.equal(set.nextPeriod, '2026-11');
  assert.deepEqual(await runAccountantQueue(db, now - 1), { checked: 0, created: 0, failed: 0 });
  const results = await Promise.all([runAccountantQueue(db, now), runAccountantQueue(db, now)]);
  assert.equal(results.reduce((sum, result) => sum + result.created, 0), 1);
  assert.equal((await workspace.collection('accountant_exports').get()).size, 1);
  assert.equal((await GET(request('staff', '&action=workbook&period=2026-11'))).status, 403);
  const response = await GET(request('owner', '&action=workbook&period=2026-11'));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  const workbook = read(Buffer.from(await response.arrayBuffer()));
  const register = utils.sheet_to_json(workbook.Sheets['Sales Register'], { header: 1 });
  assert.deepEqual(register[3], ['2026-11-20', 'BOOK-001', 'Customer', 100, 18, 118]);
  assert.equal(register.length, 4);
  const cash = utils.sheet_to_json(workbook.Sheets['Cash Flow'], { header: 1 });
  assert.deepEqual(cash.slice(3), [['Total Inflows', 40], ['Total Outflows', 20], ['Net Operating Cash Flow', 20]]);
  assert.equal((await (await GET(request('owner'))).json()).nextPeriod, '2026-12');
  await manageAccountantExports(db, actors.owner.localId, { ...input, enabled: false }, now);
  assert.deepEqual(await runAccountantQueue(db, scheduleDueAt('2027-01-01', zone)), { checked: 0, created: 0, failed: 0 });
  process.env.CRON_SECRET = 'synthetic-accountant-cron-secret';
  assert.equal((await cron(new Request('http://localhost/api/workspace-data/cron'))).status, 401);
  assert.equal((await cron(new Request('http://localhost/api/workspace-data/cron', {
    headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
  }))).status, 200);
});

test('signed recovery preserves balances, linked documents and receipt bytes in an owner-only copy', async () => {
  assert.equal((await GET(request('staff', '&action=backup'))).status, 403);
  const download = await GET(request('owner', '&action=backup'));
  assert.equal(download.status, 200);
  const backup = await download.json();
  const query = `&action=restore&requestId=${randomUUID()}`;
  assert.equal((await POST(request('outsider', query, backup))).status, 403);
  assert.equal((await POST(request('owner', query, { ...backup, payload: backup.payload + 'a' }))).status, 400);
  const restores = await Promise.all([POST(request('owner', query, backup)), POST(request('owner', query, backup))]);
  assert.deepEqual(restores.map(response => response.status), [200, 200]);
  const [{ businessId }, replay] = await Promise.all(restores.map(response => response.json()));
  assert.equal(replay.businessId, businessId);
  assert.notEqual(businessId, workspace.id);
  const recovered = db.collection('businesses').doc(businessId);
  assert.equal((await recovered.get()).get('name'), 'Recovery Traders (restored)');
  assert.equal((await recovered.collection('members').get()).size, 1);
  assert.equal((await recovered.collection('invites').get()).size, 0);
  const restoredRecords = (await recovered.collection('transactions').get()).docs.map(doc => ({ ...doc.data(), id: doc.id }));
  assert.equal(buildPartyLedger(party, restoredRecords).balance, buildPartyLedger(party, [
    { ...invoice, id: 'invoice' }, { ...payment, id: 'payment' }, { ...invoice, id: 'new-month' },
    { ...nextMonthPayment, id: 'next-month-payment' },
  ]).balance);
  assert.equal(restoredRecords.find(doc => doc.id === 'payment').linkedInvoiceId, 'invoice');
  assert.deepEqual((await recovered.collection('items').doc('widget').get()).get('stockByGodown'), [{ godownId: 'main', quantity: 8 }]);
  assert.equal((await db.doc(`${recovered.path}/bank_accounts/bank`).get()).get('currentBalance'), 140);
  assert.ok((await db.doc(`${recovered.path}/bank_accounts/bank/statements/november`).get()).get('importedAt')
    .isEqual(new Timestamp(1_785_000_000, 700_000)));
  assert.equal((await db.doc(`${recovered.path}/bank_accounts/bank/statement_rows/deposit`).get()).get('match.recordId'), 'payment');
  assert.equal((await recovered.collection('recurring_schedules').doc('monthly-sale').get()).get('status'), 'cancelled');
  assert.equal((await workspace.collection('recurring_schedules').doc('monthly-sale').get()).get('status'), 'active');
  assert.equal((await recovered.collection('business_approvals').doc('pending').get()).get('status'), 'rejected');
  const reports = await db.collection('report_snapshots').where('businessId', '==', businessId).get();
  assert.equal(reports.size, 1);
  assert.equal(reports.docs[0].get('shareId'), undefined);
  const restoredReceipt = await downloadExpenseReceipt(db, receiptBucket(app), actors.owner.localId,
    { businessId, expenseId: 'rent-record', receiptId: receipt.id });
  assert.deepEqual(restoredReceipt.bytes, receiptBytes);
  const exportDoc = 'accountant_exports/2026-11';
  assert.deepEqual((await db.doc(`${recovered.path}/${exportDoc}`).get()).get('workbook'),
    (await db.doc(`${workspace.path}/${exportDoc}`).get()).get('workbook'));
});

test('a receipt write failure leaves no restored workspace visible and the same request can be retried', async () => {
  const backup = JSON.parse(await createWorkspaceBackup(workspace, actors.owner.localId, () => receiptBucket(app)));
  const archive = verifyWorkspaceBackup(backup);
  const restoreId = randomUUID();
  const previous = (await db.collection('businesses').get()).size;
  await assert.rejects(() => restoreWorkspaceBackup(db, actors.owner.localId, restoreId, archive, () => ({
    file: () => ({ save: async () => { throw new Error('Synthetic Storage failure'); }, delete: async () => {} }),
  })), /Synthetic Storage failure/);
  assert.equal((await db.collection('businesses').get()).size, previous);
  const saved = await restoreWorkspaceBackup(db, actors.owner.localId, restoreId, archive, () => receiptBucket(app));
  assert.ok(saved.businessId);
});

test('a failed workbook stays due and is generated once on the next eligible check', async () => {
  const target = db.collection('businesses').doc();
  await target.set({ ownerId: actors.owner.localId });
  await manageAccountantExports(db, actors.owner.localId, { action: 'save', businessId: target.id, timeZone: zone, enabled: true }, now);
  const run = db.runTransaction.bind(db);
  let failed = false;
  db.runTransaction = async (callback, options) => {
    if (!failed && options?.readOnly) {
      failed = true;
      throw new Error('Synthetic workbook read failure');
    }
    return run(callback, options);
  };
  try {
    assert.deepEqual(await runAccountantQueue(db, now), { checked: 1, created: 0, failed: 1 });
  } finally {
    delete db.runTransaction;
  }
  const schedule = target.collection('_accountantSchedules').doc('monthly');
  assert.equal((await schedule.get()).get('nextPeriod'), '2026-11');
  assert.match((await schedule.get()).get('lastFailure'), /could not be generated/);
  assert.deepEqual(await runAccountantQueue(db, now + 3_599_999), { checked: 0, created: 0, failed: 0 });
  assert.deepEqual(await runAccountantQueue(db, now + 3_600_000), { checked: 1, created: 1, failed: 0 });
  assert.equal((await target.collection('accountant_exports').get()).size, 1);
  assert.equal((await schedule.get()).get('lastFailure'), undefined);
});

async function vault(body, status = 200, actor = 'owner') {
  const response = await recovery(request(actor, '', body));
  const result = await response.json();
  assert.equal(response.status, status, JSON.stringify(result).slice(0, 200));
  return result;
}

test('vault paginates, checks file integrity, resumes privately and restores exact receipt bytes once', async () => {
  const businessId = workspace.id, id = randomUUID();
  for (const actor of [null, 'staff', 'outsider']) {
    await vault({ action: 'start', businessId, id }, actor ? 403 : 401, actor);
  }
  for (let i = 0; i < 2; i++) {
    const batch = db.batch();
    for (let j = 0; j < 250; j++) batch.create(workspace.collection('_financialHistory').doc(), { label: 'Event ' + i + '-' + j });
    await batch.commit();
  }
  let p = await vault({ action: 'start', businessId, id });
  const first = { action: 'advance', id, index: p.frames };
  p = await vault(first);
  assert.equal(p.state, 'saving');
  assert.equal((await vault(first)).frames, p.frames);
  await vault({ action: 'restore', requestId: randomUUID(), id, index: 0 }, 409);
  while (p.state === 'saving') p = await vault({ action: 'advance', id, index: p.frames });
  assert.ok(p.count > 500);
  assert.equal(p.state, 'ready');
  const lines = [];
  for (let index = 0; index < p.frames; index++) {
    lines.push((await vault({ action: 'download', id, index })).line);
  }
  await vault({ action: 'download', id, index: 0 }, 403, 'outsider');
  const copy = randomUUID();
  const push = line => ({ action: 'import', id: copy, line });
  await vault(push(lines[0]), 400, 'outsider');
  await vault(push(lines[1]), 400);
  await vault(push(lines[0].slice(0, -10) + 'XXXXXXXXXX'), 400);
  await vault(push(lines[0]));
  await vault(push(lines[0]));
  await vault({ action: 'restore', id: copy, requestId: randomUUID(), index: 0 }, 409);
  for (const line of lines.slice(1)) await vault(push(line));
  const restore = { action: 'restore', id: copy, requestId: randomUUID(), index: 0 };
  const previous = (await db.collection('businesses').get()).size;
  let cursor = await vault(restore);
  cursor = await vault({ ...restore, index: cursor.next });
  assert.equal((await db.collection('businesses').get()).size, previous);
  assert.equal((await vault(restore)).next, cursor.next);
  await vault({ action: 'remove', id: copy }, 409);
  while (!cursor.businessId) cursor = await vault({ ...restore, index: cursor.next });
  assert.deepEqual(await vault(restore), cursor);
  const restored = db.collection('businesses').doc(cursor.businessId);
  assert.equal((await restored.collection('_financialHistory').get()).size, 500);
  assert.equal((await restored.collection('members').get()).size, 1);
  assert.equal((await restored.collection('recurring_schedules').doc('monthly-sale').get()).get('status'), 'cancelled');
  assert.equal((await db.doc(restored.path + '/bank_accounts/bank/statement_rows/deposit').get()).get('match.recordId'), 'payment');
  const restoredFile = await downloadExpenseReceipt(db, receiptBucket(app), actors.owner.localId,
    { businessId: restored.id, expenseId: 'rent-record', receiptId: receipt.id });
  assert.deepEqual(restoredFile.bytes, receiptBytes);
  await vault({ action: 'discard', id: copy, requestId: restore.requestId }, 409);
  const abandoned = { ...restore, requestId: randomUUID() };
  const started = await vault(abandoned);
  await vault({ ...abandoned, index: started.next });
  const staged = (await db.doc('_recoveryVault/' + actors.owner.localId + '/points/' + copy).get()).get('restore.destination');
  const discard = { action: 'discard', id: copy, requestId: abandoned.requestId };
  await vault(discard, 409, 'staff');
  await vault(discard);
  await vault(discard);
  await vault(abandoned, 409);
  assert.equal((await db.doc('businesses/' + staged).collection('_financialHistory').get()).size, 0);
  assert.equal((await db.doc('_recoveryReservations/' + staged).get()).exists, false);
  await vault({ action: 'remove', id: copy });
  assert.equal((await restored.get()).exists, true);
});

test('vault can rebuild from a separate encrypted file when the original workspace is gone', async () => {
  const business = db.collection('businesses').doc();
  await business.set({ ownerId: actors.owner.localId, name: 'Lost workspace' });
  const value = Buffer.alloc(1500, 71);
  await business.collection('items').doc('example').set({ value });
  const id = randomUUID();
  let p = await vault({ action: 'start', businessId: business.id, id });
  while (p.state !== 'ready') p = await vault({ action: 'advance', id, index: p.frames });
  const lines = [];
  for (let index = 0; index < p.frames; index++) lines.push((await vault({ action: 'download', id, index })).line);
  await vault({ action: 'remove', id });
  await db.recursiveDelete(business);
  const copy = randomUUID(), requestId = randomUUID();
  for (const line of lines) await vault({ action: 'import', id: copy, line });
  let state = { next: 0 };
  while (!state.businessId) state = await vault({ action: 'restore', id: copy, requestId, index: state.next });
  assert.deepEqual((await db.doc('businesses/' + state.businessId + '/items/example').get()).get('value'), value);
});

test('vault scheduled runs require authentication, retain three points and respect opt-out', async () => {
  process.env.CRON_SECRET = randomUUID();
  const run = token => recoveryCron(new Request('http://localhost/api/recovery/cron', { headers: { Authorization: 'Bearer ' + token } }));
  assert.equal((await run('bad')).status, 401);
  const business = db.collection('businesses').doc();
  await business.set({ name: 'Scheduled', ownerId: actors.owner.localId });
  const schedule = { action: 'schedule', businessId: business.id, enabled: true };
  await vault(schedule, 403, 'staff');
  await vault(schedule);
  for (let i = 0; i < 4; i++) {
    await db.collection('_backupSchedules').doc(business.id).update({ due: 0 });
    assert.equal((await (await run(process.env.CRON_SECRET)).json()).created, 1);
  }
  const list = await vault({ action: 'list', businessId: business.id });
  assert.equal(list.rows.filter(row => row.source === business.id && row.automatic).length, 3);
  assert.ok(list.lastSuccess);
  const ref = db.collection('_backupSchedules').doc(business.id);
  await ref.update({ due: 0 });
  const secret = process.env.WORKSPACE_BACKUP_SECRET;
  try {
    delete process.env.WORKSPACE_BACKUP_SECRET;
    assert.equal((await run(process.env.CRON_SECRET)).status, 503);
  } finally { process.env.WORKSPACE_BACKUP_SECRET = secret; }
  const failure = await vault({ action: 'list', businessId: business.id });
  assert.match(failure.failure, /incomplete/);
  assert.equal(failure.lastSuccess, list.lastSuccess);
  assert.equal(failure.rows.filter(row => row.source === business.id && row.automatic).length, 3);
  await ref.update({ due: 0 });
  assert.equal((await run(process.env.CRON_SECRET)).status, 200);
  assert.equal((await vault({ action: 'list', businessId: business.id })).failure, null);
  await ref.update({ lastSuccess: 1, enabledAt: 1 });
  assert.match((await vault({ action: 'list', businessId: business.id })).failure, /overdue/);
  await vault({ ...schedule, enabled: false });
  assert.equal((await (await run(process.env.CRON_SECRET)).json()).created, 0);
});

test('job monitoring blocks overlap, flags partial failures and recovers after an interrupted run', async () => {
  const { monitoredJob } = await import('../../lib/firebase/cronMonitor.ts');
  const ref = db.doc('_jobStatus/test');
  const headers = { Authorization: 'Bearer ' + process.env.CRON_SECRET };
  const run = (failed, method = 'GET') => monitoredJob(new Request('http://localhost/', { headers, method }),
    'test', async () => ({ failed }));
  assert.equal((await run(0, 'HEAD')).status, 405);
  assert.equal((await ref.get()).exists, false);
  await ref.set({ state: 'running', started: Date.now() });
  assert.equal((await run(0)).status, 409);
  await ref.update({ started: 1 });
  assert.equal((await run(2)).status, 503);
  assert.equal((await ref.get()).get('counts.failed'), 2);
  assert.equal((await run(0)).status, 200);
  const state = await ref.get();
  assert.ok(state.get('lastFailure') && state.get('lastSuccess'));
  assert.equal(state.get('state'), 'ok');
});

test('invitation composition authenticates first, limits bytes and requires workspace ownership', async () => {
  const { POST: invite } = await import('../../app/api/team/invite/route.ts');
  const input = JSON.stringify({ businessId: workspace.id, inviteId: 'fixture@example.test', mode: 'compose' });
  const send = (actor, body, headers = {}) => invite(new Request('http://localhost/api/team/invite', {
    method: 'POST', body, headers: { Authorization: 'Bearer ' + (actors[actor]?.idToken ?? 'invalid'), ...headers },
  }));
  assert.equal((await send('invalid', '{')).status, 401);
  assert.equal((await send('owner', '{')).status, 400);
  assert.equal((await send('owner', input, { 'Content-Length': '4097' })).status, 413);
  assert.equal((await send('owner', ' '.repeat(4096) + input)).status, 413);
  assert.equal((await send('staff', input)).status, 403);
  assert.equal((await send('outsider', input)).status, 403);
  assert.equal((await send('owner', input)).status, 409);
});
