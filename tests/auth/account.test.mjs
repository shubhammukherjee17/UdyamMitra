import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { after, before, test } from 'node:test';
import { deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

for (const env of ['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST']) {
  assert.match(process.env[env] ?? '', /^127\.0\.0\.1:\d+$/);
}
process.env.FIREBASE_PROJECT_ID = 'demo-udyammitra-auth-test';
const hooks = registerHooks({ resolve(name, context, next) {
  return next(name.startsWith('@/') ? new URL(`../../${name.slice(2)}.ts`, import.meta.url).href : name, context);
} });
const { POST } = await import('../../app/api/account/route.ts');
const { privacyDeadline, requireRecentLogin } = await import('../../lib/account/privacy.ts');
const { reviewCase, freezeCase, finishCase, expireReceipts } = await import('../../lib/account/review.ts');
const { getFirebaseAdmin } = await import('../../lib/firebase/admin.ts');
const app = getFirebaseAdmin();
const db = getFirestore(app);
const auth = getAuth(app);
const accounts = {};
const post = (name, action, fields = {}) => POST(new Request('http://localhost/api/account', {
  method: 'POST', headers: accounts[name] ? { Authorization: 'Bearer ' + accounts[name].idToken } : {},
  body: JSON.stringify({ action, ...fields }),
}));
const record = name => db.collection('_accountPrivacy').doc(accounts[name].localId);
const submit = (name, revision = 0) => post(name, 'request', { confirmation: 'DELETE', revision });

before(async () => {
  for (const name of ['requester', 'peer', 'detached', 'finalize']) {
    const response = await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST +
      '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'privacy-' + name + '@example.test', password: 'Emulator-only-2026', returnSecureToken: true }),
    });
    assert.equal(response.status, 200);
    accounts[name] = await response.json();
    await db.collection('users').doc(accounts[name].localId).set({ name, unrelated: 'must-not-export' });
  }
});
after(async () => { hooks.deregister(); await deleteApp(app); });

test('account actions require the caller and recent authentication, never a supplied UID', async () => {
  assert.equal((await post(null, 'status')).status, 401);
  assert.equal((await post('peer', 'export', { uid: accounts.requester.localId })).status, 400);
  assert.equal((await post('peer', 'request', { revision: 0 })).status, 400);
  assert.equal((await post('peer', 'status', { extra: 'x'.repeat(1024) })).status, 413);
  for (const t of [undefined, NaN, 699, 1061]) assert.throws(() => requireRecentLogin(t, 1000000));
  requireRecentLogin(700, 1000000);
  const res = await post('peer', 'export');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control'), /no-store/);
  const body = await res.json();
  assert.equal(body.account.uid, accounts.peer.localId);
  assert.equal(body.profile.name, 'peer');
  assert.doesNotMatch(JSON.stringify(body), /must-not-export|passwordHash|refreshToken|requester/);
});

test('deletion race has one winner, preserves deadlines and prevents stale or cross-user cancellation', async () => {
  assert.equal((await privacyDeadline(db)), 'clear');
  const pair = await Promise.all([submit('requester'), submit('requester')]);
  assert.deepEqual(pair.map(r => r.status).sort(), [200, 409]);
  const { deletion, revision } = await pair.find(r => r.ok).json();
  assert.equal(deletion.due - deletion.requested, 30 * 86400000);
  assert.equal(await privacyDeadline(db, deletion.due - 1000), 'due-soon');
  assert.equal(await privacyDeadline(db, deletion.due), 'overdue');
  assert.equal((await post('requester', 'cloud', { enabled: false, revision })).status, 409);
  const args = { caseId: deletion.caseId, revision };
  assert.equal((await post('peer', 'cancel', args)).status, 409);
  await reviewCase(record('requester'), args.caseId);
  assert.equal((await post('requester', 'cancel', { ...args, revision: 2 })).status, 409);
  await reviewCase(record('requester'), args.caseId, true);
  assert.equal((await post('requester', 'cancel', args)).status, 409);
  assert.equal((await post('requester', 'cancel', { ...args, revision: 3 })).status, 200);
  assert.equal(await privacyDeadline(db), 'clear');
  await assert.rejects(reviewCase(record('requester'), args.caseId));
});

test('operator cannot freeze a business owner, a linked member or unresolved backups', async () => {
  const ref = record('requester');
  const { deletion } = await (await submit('requester', 4)).json();
  await reviewCase(ref, deletion.caseId);
  const biz = db.collection('businesses').doc();
  await biz.set({ ownerId: ref.id });
  const freeze = () => freezeCase(auth, ref, deletion.caseId);
  await assert.rejects(freeze(), /Resolve business/);
  await biz.update({ ownerId: record('peer').id });
  await biz.collection('members').doc(ref.id).set({ status: 'active', uid: ref.id });
  await assert.rejects(freeze(), /Resolve business/);
  await biz.collection('members').doc(ref.id).set({ role: 'custom' });
  await db.collection('users').doc(ref.id).update({ currentBusinessId: biz.id });
  await assert.rejects(freeze(), /linked membership/);
  await biz.collection('members').doc(ref.id).delete();
  await db.collection('_recoveryVault').doc(ref.id).collection('points').doc('demo').set({ ready: true });
  await assert.rejects(freeze(), /Resolve business/);
  assert.equal((await auth.getUser(ref.id)).disabled, false);
  assert.equal((await biz.get()).exists, true);
});

test('reviewed removal waits for sessions, retries after Auth deletion and expires its receipt', async () => {
  const ref = record('detached');
  const { deletion: { caseId } } = await (await submit('detached')).json();
  await assert.rejects(freezeCase(auth, ref, caseId));
  await reviewCase(ref, caseId);
  await freezeCase(auth, ref, caseId);
  await assert.rejects(reviewCase(ref, caseId, true));
  assert.equal((await post('detached', 'status')).status, 401);
  await assert.rejects(finishCase(auth, ref, caseId), /drained/);
  await ref.update({ frozenAt: Date.now() - 70 * 60000 });
  await auth.deleteUser(ref.id);
  await finishCase(auth, ref, caseId);
  assert.equal((await ref.get()).exists, false);
  assert.equal((await db.collection('users').doc(ref.id).get()).exists, false);
  const receipt = db.collection('_privacyReceipts').doc(caseId);
  assert.deepEqual(Object.keys((await receipt.get()).data()).sort(), ['completed', 'expires', 'requested']);
  assert.equal(await expireReceipts(db), 0);
  await receipt.update({ expires: 0 });
  assert.equal(await expireReceipts(db), 1);
  assert.equal((await post('peer', 'revoke')).status, 200);
});

test('finalization deletes only the disabled, reviewed identity after the wait', async t => {
  const ref = record('finalize');
  const { deletion: { caseId } } = await (await submit('finalize')).json();
  await reviewCase(ref, caseId);
  await freezeCase(auth, ref, caseId);
  const frozen = (await ref.get()).get('frozenAt');
  t.mock.timers.enable({ apis: ['Date'], now: frozen + 66 * 60000 });
  await finishCase(auth, ref, caseId);
  await assert.rejects(auth.getUser(ref.id), { code: 'auth/user-not-found' });
  assert.equal((await auth.getUser(record('peer').id)).disabled, false);
  assert.equal((await ref.get()).exists, false);
});
