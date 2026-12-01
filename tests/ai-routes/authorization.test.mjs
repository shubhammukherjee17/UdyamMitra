import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { before, beforeEach, after, test } from 'node:test';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { jsPDF } from 'jspdf';

const projectId = 'demo-udyammitra-ai-test';
assert.match(process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
process.env.FIREBASE_PROJECT_ID = projectId;
process.env.NVIDIA_API_KEY = 'stub-provider-key';

const resolver = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      return nextResolve(new URL(`../../${specifier.slice(2)}.ts`, import.meta.url).href, context);
    }
    return nextResolve(specifier === 'next/server' ? 'next/server.js' : specifier, context);
  },
});

const handlers = {
  chat: (await import('../../app/api/chat/route.ts')).POST,
  tax: (await import('../../app/api/tax-assistant/route.ts')).POST,
  extract: (await import('../../app/api/ai/extract-transaction/route.ts')).POST,
  insights: (await import('../../app/api/ai/financial-intelligence/route.ts')).POST,
  vision: (await import('../../app/api/vision/route.ts')).POST,
};
const { getFirebaseAdmin } = await import('../../lib/firebase/admin.ts');
const { postWorkspaceAI } = await import('../../lib/ai/client.ts');
const { workspaceRevision } = await import('../../lib/workspace/revision.ts');
const originalFetch = globalThis.fetch;
const calls = [];
let providerStatus;
const app = initializeApp({ projectId }, 'ai-test-fixtures');
const db = getFirestore(app);
const workspace = db.collection('businesses').doc('workspace-a');
const accounts = {
  owner: null, outsider: null, revoked: { aiTools: 'edit', purchases: 'edit' },
  viewer: { aiTools: 'view', purchases: 'view', inventory: 'view' },
  purchasing: { purchases: 'edit' }, inventory: { inventory: 'edit' }, disabled: { aiTools: 'edit' },
};
const tokens = {};
const vision = 'data:text/csv;base64,' + Buffer.from('Product,Quantity\nSample,2').toString('base64');
const inputs = {
  chat: { message: 'Suggest a creative storefront strategy for next quarter.' },
  tax: { message: 'Explain GST in simple terms.' },
  extract: { text: 'Paid 200 rupees for supplies.' },
  insights: { transactions: [{ type: 'sale_invoice', amount: 200, date: '2026-01-01' }] },
  vision: { fileBase64: vision },
};

before(async () => {
  globalThis.fetch = async (url, init) => {
    if (String(url) !== 'https://integrate.api.nvidia.com/v1/chat/completions') return originalFetch(url, init);
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer stub-provider-key');
    assert.ok(init.signal);
    calls.push(JSON.parse(init.body));
    return Response.json({ choices: [{ message: { content: '{"summary":"Stub provider reply"}' } }] }, {
      status: providerStatus,
    });
  };
  await workspace.set({ ownerId: 'owner' });
  await db.collection('businesses').doc('workspace-b').set({ ownerId: 'owner' });
  for (const [uid, permissions] of Object.entries(accounts)) {
    const email = `${uid}@example.test`;
    const password = 'emulator-test-password';
    if (permissions) {
      const status = uid === 'revoked' ? 'revoked' : 'active';
      await workspace.collection('members').doc(uid).set({ role: 'custom', status, permissions });
    }
    await getAuth(app).createUser({ uid, email, password });
    const login = await originalFetch(
      `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) },
    );
    assert.equal(login.status, 200);
    tokens[uid] = (await login.json()).idToken;
  }
  await getAuth(app).updateUser('disabled', { disabled: true });
});

beforeEach(async () => {
  calls.length = 0;
  providerStatus = 200;
  await Promise.all(Object.keys(accounts).map((uid) => db.collection('_aiRequestLimits').doc(uid).delete()));
});

after(async () => {
  globalThis.fetch = originalFetch;
  resolver.deregister();
  await Promise.all([deleteApp(app), deleteApp(getFirebaseAdmin())]);
});

function post(route, actor, input = {}, rawBody, headers = {}) {
  return handlers[route](new Request('http://localhost/api', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(actor ? { Authorization: `Bearer ${tokens[actor] ?? actor}` } : {}),
      ...headers,
    },
    body: rawBody ?? JSON.stringify({ businessId: 'workspace-a', ...inputs[route], ...input }),
  }));
}

test('all five routes deny anonymous, invalid-token, disabled, unrelated and revoked callers', async () => {
  for (const route of Object.keys(handlers)) {
    for (const [actor, expected] of [[null, 401], ['invalid-token', 401], ['disabled', 401], ['outsider', 403], ['revoked', 403]]) {
      assert.equal((await post(route, actor)).status, expected, `${route} / ${actor}`);
    }
  }
  assert.equal(calls.length, 0);
});

test('each authorized route reaches the stub provider and retains its response shape', async () => {
  const expectedField = { chat: 'reply', tax: 'reply', extract: 'result', insights: 'insights', vision: 'result' };
  for (const route of Object.keys(handlers)) {
    const response = await post(route, 'owner');
    assert.equal(response.status, 200, route);
    assert.ok((await response.json())[expectedField[route]], route);
  }
  assert.equal(calls.length, 5);
  assert.equal((await post('chat', 'owner', { message: 'Who owes me money?' })).status, 200);
  assert.equal(calls.length, 5, 'local chat should use no provider call');
});

test('AI tools and OCR check the corresponding workspace permissions and mode', async () => {
  assert.equal((await post('chat', 'viewer')).status, 200);
  assert.equal((await post('extract', 'viewer', { businessId: 'workspace-b' })).status, 403);
  assert.equal((await post('tax', 'purchasing')).status, 403);
  assert.equal((await post('vision', 'viewer')).status, 403);
  assert.equal((await post('vision', 'purchasing')).status, 200);
  assert.equal((await post('vision', 'purchasing', { mode: 'item' })).status, 403);
  assert.equal((await post('vision', 'inventory')).status, 403);
  for (const mode of ['item', 'bulk_items']) {
    assert.equal((await post('vision', 'inventory', { mode })).status, 200);
  }
  assert.equal(calls.length, 4);
});

test('oversized, malformed, unsupported and overlong inputs do not reach the provider', async () => {
  assert.equal((await post('chat', 'owner', {}, '{')).status, 400);
  assert.equal((await post('chat', 'owner', { message: 'X'.repeat(4_001) })).status, 400);
  assert.equal((await post('chat', 'owner', { businessId: 'workspaces/invalid' })).status, 400);
  assert.equal((await post('tax', 'owner', { history: [{ role: 'system', parts: [{ text: 'invalid' }] }] })).status, 400);
  assert.equal((await post('insights', 'owner', { transactions: Array(51).fill(inputs.insights.transactions[0]) })).status, 400);
  assert.equal((await post('extract', 'owner', { text: '₹'.repeat(6_000) })).status, 413);
  assert.equal((await post('vision', 'owner', {}, '{}', { 'Content-Length': '5000000' })).status, 413);
  assert.equal((await post('vision', 'owner', { fileBase64: 'A'.repeat(4 * 1024 * 1024) })).status, 413);
  assert.equal((await post('vision', 'owner', { fileBase64: 'data:image/svg+xml;base64,AAAA' })).status, 415);
  assert.equal((await post('vision', 'owner', { fileBase64: 'data:image/png;base64,????' })).status, 400);
  assert.equal(calls.length, 0);
});

test('synthetic PDF and image scans stay within document and input limits', async () => {
  const pdf = new jsPDF();
  pdf.text('Synthetic purchase invoice for 200 INR', 10, 20);
  const file = () => `data:application/pdf;base64,${Buffer.from(pdf.output('arraybuffer')).toString('base64')}`;
  assert.equal((await post('vision', 'owner', { fileBase64: file() })).status, 200);
  assert.match(calls[0].messages[1].content, /Synthetic purchase invoice/);
  for (let page = 0; page < 15; page++) pdf.addPage();
  assert.equal((await post('vision', 'owner', { fileBase64: file() })).status, 413);
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
  assert.equal((await post('vision', 'owner', { fileBase64: undefined, imageBase64: png })).status, 200);
  assert.equal(calls[1].messages[0].content[1].image_url.url, png);
  assert.equal(calls.length, 2);
});

test('atomic quotas withstand concurrent use, apply across workspaces and reset', async () => {
  const quota = db.collection('_aiRequestLimits').doc('owner');
  const responses = await Promise.all(Array.from({ length: 6 }, (_, i) =>
    post('insights', 'owner', { businessId: i % 2 ? 'workspace-a' : 'workspace-b' })));
  assert.equal(responses.filter((response) => response.status === 200).length, 4);
  for (const response of responses.filter((response) => response.status !== 200)) {
    assert.equal(response.status, 429);
    assert.ok(Number(response.headers.get('retry-after')) > 0);
  }
  assert.equal(calls.length, 4);
  await quota.update({ total: 24 });
  assert.equal((await post('chat', 'owner')).status, 429);
  assert.equal(calls.length, 4);
  await quota.update({ resetAt: Timestamp.fromMillis(Date.now() - 1) });
  assert.equal((await post('insights', 'owner')).status, 200);
  assert.equal((await quota.get()).get('total'), 1);
});

test('provider failures return controlled errors and preserve the chat fallback', async () => {
  providerStatus = 401;
  const response = await post('extract', 'owner');
  assert.equal(response.status, 502);
  assert.doesNotMatch(await response.text(), /Stub provider reply|stub-provider-key/);
  assert.equal((await post('vision', 'owner')).status, 502);
  const chat = await post('chat', 'owner');
  assert.equal(chat.status, 200);
  assert.match((await chat.json()).reply, /I'm here to help/);
});

test('even the workspace owner cannot read or reset rate limits through Firestore clients', async () => {
  assert.equal((await post('extract', 'owner')).status, 200);
  const environment = await initializeTestEnvironment({ projectId });
  try {
    const quota = environment.authenticatedContext('owner').firestore().doc('_aiRequestLimits/owner');
    await assertFails(quota.get());
    await assertFails(quota.delete());
  } finally {
    await environment.cleanup();
  }
});

test('the UI request helper sends Firebase authorization and discards stale workspace requests', async () => {
  const providerFetch = globalThis.fetch;
  globalThis.fetch = (url, init) => url === '/api/chat'
    ? handlers.chat(new Request('http://localhost/api/chat', init))
    : providerFetch(url, init);
  try {
    const user = { getIdToken: async () => tokens.viewer };
    const result = await postWorkspaceAI('/api/chat', user, 'workspace-a', {
      ...inputs.chat, businessId: 'workspace-b',
    });
    assert.match(result.reply, /Stub provider reply/);
    await assert.rejects(postWorkspaceAI('/api/chat', user, 'workspace-b', inputs.chat), /do not have access/);

    const pending = postWorkspaceAI('/api/chat', user, 'workspace-a', inputs.chat);
    workspaceRevision.invalidate();
    await assert.rejects(pending, /workspace changed/);
    assert.equal(calls.length, 1);
  } finally {
    globalThis.fetch = providerFetch;
  }
});
