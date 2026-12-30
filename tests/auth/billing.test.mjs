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
import { createHmac } from 'node:crypto';
const { POST } = await import('../../app/api/billing/route.ts');
const { POST: webhook } = await import('../../app/api/billing/webhook/route.ts');
const { getFirebaseAdmin } = await import('../../lib/firebase/admin.ts');
const app = getFirebaseAdmin();
const db = getFirestore(app);
const biz = db.collection('businesses').doc();
const actors = {};
const create = { action: 'create', plan: 'starter-monthly', consent: true };
const request = (data, actor = 'owner') => POST(new Request('http://localhost/api/billing', {
  method: 'POST', headers: actor ? { Authorization: 'Bearer ' + actors[actor].idToken } : {},
  body: JSON.stringify({ businessId: biz.id, ...data }),
}));
const original = globalThis.fetch;
before(async () => {
  for (const role of ['owner', 'other']) {
    const response = await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'billing-' + role + '@example.test', password: 'Test-billing-only', returnSecureToken: true }),
    });
    actors[role] = await response.json();
  }
  await biz.set({ ownerId: actors.owner.localId });
});
after(async () => { globalThis.fetch = original; await deleteApp(app); aliases.deregister(); });

test('billing rejects live credentials, other users and browser-supplied amounts', async () => {
  process.env.RAZORPAY_TEST_KEY_ID = 'rzp_live_rejected';
  process.env.RAZORPAY_TEST_KEY_SECRET = 'test-only';
  assert.equal((await request(create, null)).status, 401);
  assert.equal((await request(create, 'other')).status, 403);
  assert.equal((await request({ ...create, amount: 1 })).status, 400);
  assert.equal((await request({ ...create, consent: false })).status, 400);
  assert.equal((await request(create)).status, 503);
});

test('Razorpay contract, concurrent creates, signed renewal sync, cancellation and test isolation', async () => {
  process.env.RAZORPAY_TEST_KEY_ID = 'rzp_test_demo';
  process.env.RAZORPAY_TEST_KEY_SECRET = 'test-only';
  process.env.RAZORPAY_TEST_WEBHOOK_SECRET = 'demo-hook';
  let created = 0;
  const sub = { id: 'sub_Demo', plan_id: 'plan_Demo', quantity: 1, total_count: 12, status: 'created',
    paid_count: 0, short_url: 'https://rzp.io/i/test' };
  globalThis.fetch = async (url, opts) => {
    if (!String(url).startsWith('https://api.razorpay.com/v1/')) return original(url, opts);
    const data = opts.body && JSON.parse(opts.body);
    if (url.endsWith('/plans')) {
      assert.equal(data.item.amount, 14900);
      assert.equal(data.period, 'monthly');
      return Response.json({ ...data, id: sub.plan_id });
    }
    if (url.endsWith('/subscriptions')) {
      assert.equal(data.total_count, 12);
      assert.equal(data.plan_id, sub.plan_id);
      created++;
    }
    if (url.endsWith('/cancel')) sub.status = 'cancelled';
    return Response.json(sub);
  };
  const results = await Promise.all([request(create), request(create)]);
  assert.ok(results.some(r => r.ok));
  assert.ok(results.every(r => r.ok || r.status === 409));
  assert.equal(created, 1);
  assert.equal((await (await request(create)).json()).subscription.url, sub.short_url);
  sub.short_url = 'https://example.org/redirect';
  assert.equal((await request(create)).status, 502);
  sub.status = 'active';
  sub.paid_count = 2;
  const body = JSON.stringify({ event: 'subscription.charged', payload: { subscription: { entity: { id: sub.id } } } });
  const signature = createHmac('sha256', 'demo-hook').update(body).digest('hex');
  const notify = raw => webhook(new Request('http://localhost/api/billing/webhook', {
    method: 'POST', body: raw, headers: { 'x-razorpay-signature': signature },
  }));
  assert.equal((await notify(body + ' ')).status, 401);
  assert.equal((await notify(body)).status, 204);
  assert.equal((await notify(body)).status, 204);
  const record = await db.collection('_razorpayTestSubscriptions').doc(biz.id).get();
  assert.equal(record.get('record.paid'), 2);
  assert.equal((await request({ action: 'cancel', id: 'sub_Wrong' })).status, 409);
  const cancelled = await request({ action: 'cancel', id: sub.id });
  assert.equal((await cancelled.json()).subscription.status, 'cancelled');
  assert.equal((await db.collection('users').doc(actors.owner.localId).get()).exists, false);
});
