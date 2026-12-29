import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { before, beforeEach, after, test } from 'node:test';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { jsPDF } from 'jspdf';
import Tesseract from 'tesseract.js';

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
let providerOverride;
let localOcrText;
let workersTerminated;
const originalCreateWorker = Tesseract.createWorker;
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAAXNSR0IArs4c6QAAAARzQklUCAgICHwIZIgAAAALSURBVAiZY2AAAgAABQABYlUyiAAAAABJRU5ErkJggg==';
const receipt = { vendorName: 'Synthetic Supplier', date: '2026-01-02', number: 'QA-20',
  items: [{ name: 'Clips', quantity: 2, rate: 25, taxRate: 18 }] };
const catalogItem = { name: 'Synthetic Clips', type: 'product', purchasePrice: 25, openingStock: 7, unit: 'PCS' };

function fulfill(payload) {
  const prompt = payload.messages[0].content;
  if (prompt.includes('purchase invoice or receipt')) return { result: receipt };
  if (prompt.includes('inventory item details')) {
    return { result: prompt.includes('{"items":') ? { items: [catalogItem] } : catalogItem };
  }
  if (prompt.includes('financial context extraction')) return { amount: 200, type: 'expense' };
  if (prompt.includes('advanced financial intelligence')) {
    return { observations: [], recommendations: [], summary: 'Stub provider reply' };
  }
  return 'Stub provider reply';
}

function completion(content, finish_reason = 'stop') {
  return Response.json({ choices: [{ finish_reason, message: { content } }] }, { status: providerStatus });
}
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
  insights: { consent: true, totals: { month: '2026-01', documents: 2, purchaseDocuments: 0, netPurchasesINR: 0, netSalesINR: 200 } },
  vision: { fileBase64: vision },
};

before(async () => {
  Tesseract.createWorker = async () => ({
    recognize: async () => ({ data: { text: localOcrText } }),
    terminate: async () => { workersTerminated++; },
  });
  globalThis.fetch = async (url, init) => {
    if (String(url) !== 'https://integrate.api.nvidia.com/v1/chat/completions') return originalFetch(url, init);
    assert.equal(new Headers(init.headers).get('authorization'), 'Bearer stub-provider-key');
    assert.ok(init.signal);
    const payload = JSON.parse(init.body);
    calls.push(payload);
    assert.equal(payload.stream, false);
    assert.equal(payload.chat_template_kwargs.enable_thinking, false);
    if (providerOverride) return providerOverride(payload);
    const response = fulfill(payload);
    return completion(typeof response === 'string' ? response : JSON.stringify(response));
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
  providerOverride = undefined;
  localOcrText = '';
  workersTerminated = 0;
  await Promise.all(Object.keys(accounts).map((uid) => db.collection('_aiRequestLimits').doc(uid).delete()));
});

after(async () => {
  globalThis.fetch = originalFetch;
  Tesseract.createWorker = originalCreateWorker;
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
  assert.equal((await post('insights', 'owner', { transactions: [{ partyName: 'Private' }] })).status, 400);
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
  assert.equal((await post('vision', 'owner', { fileBase64: undefined, imageBase64: png })).status, 200);
  assert.equal(calls[1].messages[1].content[1].image_url.url, png);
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
  assert.match((await chat.json()).reply, /Local business questions are still available/);
});

test('structured routes reject malformed, truncated, or incompatible responses and allow fenced JSON', async () => {
  providerOverride = () => completion('{');
  assert.equal((await post('extract', 'owner')).status, 502);
  providerOverride = () => completion(JSON.stringify({ amount: 500, type: 'unknown' }));
  assert.equal((await post('extract', 'owner')).status, 502);
  providerOverride = () => completion('{"summary":"text only"}');
  assert.equal((await post('insights', 'owner')).status, 502);
  assert.equal(calls.at(-1).response_format.type, 'json_schema');
  const schema = calls.at(-1).response_format.json_schema.schema;
  assert.deepEqual(schema.required.sort(), ['observations', 'recommendations', 'summary']);
  providerOverride = () => completion(JSON.stringify({ result: { items: [{ name: 'Clips', quantity: -2, rate: 5 }] } }));
  assert.equal((await post('vision', 'owner')).status, 502);
  providerOverride = () => completion('{"amount":25,"type":"income"}', 'length');
  assert.equal((await post('extract', 'owner')).status, 502);
  providerOverride = () => completion('\x60\x60\x60json\n'+JSON.stringify({ result: receipt })+'\n\x60\x60\x60');
  const result = await post('vision', 'owner');
  assert.equal(result.status, 200);
  assert.deepEqual((await result.json()).result, receipt);
});

test('image-only PDF pages are rendered for vision and mixed PDFs keep their existing text', async () => {
  const pdf = new jsPDF();
  pdf.text('SYNTHETIC supplier and line items', 10, 20);
  pdf.addPage();
  pdf.addImage(png, 'PNG', 10, 20, 15, 15);
  const fileBase64 = 'data:application/pdf;base64,'+Buffer.from(pdf.output('arraybuffer')).toString('base64');
  const response = await post('vision', 'owner', { fileBase64 });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).result, receipt);
  const contents = calls[0].messages[1].content;
  assert.match(contents[0].text, /SYNTHETIC supplier/);
  assert.equal(contents[1].text, 'Page 2');
  assert.match(contents[2].image_url.url, /^data:image\/png;base64,/);
  assert.equal(contents.length, 3);
});

test('invalid vision output falls back to OCR and never returns an empty preview', async () => {
  providerOverride = payload => typeof payload.messages[1].content === 'string'
    ? completion(JSON.stringify({ result: receipt })) : completion('{"result":null}');
  localOcrText = 'Synthetic Supplier, Clips, 2 x 25, 18% GST';
  const success = await post('vision', 'owner', { fileBase64: png });
  assert.equal(success.status, 200);
  assert.deepEqual((await success.json()).result, receipt);
  assert.match(calls[1].messages[1].content, /Synthetic Supplier/);
  assert.equal(workersTerminated, 1);
  localOcrText = '';
  const unreadable = await post('vision', 'owner', { fileBase64: png });
  assert.equal(unreadable.status, 422);
  assert.match((await unreadable.json()).error, /Could not read text/);
  assert.equal(workersTerminated, 2);
  assert.equal(calls.length, 3);
});

test('a readable document with no matching entries returns a scan error', async () => {
  providerOverride = () => completion('{"result":null}');
  const response = await post('vision', 'owner', { mode: 'bulk_items' });
  assert.equal(response.status, 422);
  assert.match((await response.json()).error, /No readable entries matched/);
  assert.equal(calls.length, 1);
});

test('bulk PDF scans merge pages in order and never return a partial result when a batch fails', async () => {
  const pdf = new jsPDF();
  pdf.text('Synthetic price list: marker A', 10, 20);
  pdf.addPage();
  pdf.text('Synthetic price list: marker B', 10, 20);
  const fileBase64 = 'data:application/pdf;base64,' + Buffer.from(pdf.output('arraybuffer')).toString('base64');
  let failSecondPage = false;
  providerOverride = async payload => {
    const secondPage = payload.messages[1].content.includes('marker B');
    if (!secondPage) await new Promise(resolve => setTimeout(resolve, 30));
    if (secondPage && failSecondPage) throw new DOMException('batch timed out', 'TimeoutError');
    return completion(JSON.stringify({ result: { items: [{ name: secondPage ? 'Page B item' : 'Page A item' }] } }));
  };
  const input = { fileBase64, mode: 'bulk_items' };
  const complete = await post('vision', 'owner', input);
  assert.equal(complete.status, 200);
  assert.deepEqual((await complete.json()).result.items.map(item => item.name), ['Page A item', 'Page B item']);
  failSecondPage = true;
  const failed = await post('vision', 'owner', input);
  assert.equal(failed.status, 504);
  assert.equal((await failed.json()).result, undefined);
});

test('a numbered PDF price list preserves wrapped quantities and per-unit INR prices directly', async () => {
  const pdf = new jsPDF();
  pdf.setFontSize(12);
  const header = () => {
    ['#', 'SKU Code', 'Category', 'Product / Item Name', 'Qty', 'Selling Price (INR)']
      .forEach((text, i) => pdf.text(text, [10, 20, 51, 82, 150, 166][i], 20));
  };
  header();
  pdf.text('Category: Accessories', 10, 30);
  pdf.text('1', 10, 42);
  pdf.text('SAMPLE-', 20, 42);
  pdf.text('1 Accessories Sample Adapter', 20, 49);
  pdf.text('(65W, 256 GB)', 82, 57);
  pdf.text('12', 150, 57);
  pdf.text('1,29,999.50', 166, 57);
  pdf.text('Synthetic price list', 10, 270);
  pdf.text('Page 1 of 2', 166, 270);
  pdf.addPage();
  header();
  pdf.text('2', 10, 42);
  pdf.text('CABLE-2', 20, 42);
  pdf.text('Accessories', 51, 42);
  pdf.text('Sample Cable 100W', 82, 42);
  pdf.text('6', 150, 42);
  pdf.text('1,299.00', 166, 42);
  const footer = 'Total Listed Line Items: 2 Products';
  pdf.text(footer, 10, 54);
  pdf.text('18', 150, 54);
  pdf.text('-', 166, 54);
  const scan = document => post('vision', 'owner', {
    fileBase64: 'data:application/pdf;base64,' + Buffer.from(document.output('arraybuffer')).toString('base64'),
    mode: 'bulk_items',
  });

  const response = await scan(pdf);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).result.items, [
    { name: 'Sample Adapter (65W, 256 GB)', openingStock: 12, salePrice: 129999.5 },
    { name: 'Sample Cable 100W', openingStock: 6, salePrice: 1299 },
  ]);
  assert.equal(calls.length, 0);

  pdf.deletePage(2);
  pdf.text(footer, 10, 82);
  pdf.text('18', 150, 82);
  pdf.text('-', 166, 82);
  const inconsistent = await scan(pdf);
  assert.equal(inconsistent.status, 422);
  assert.match((await inconsistent.json()).error, /verify every quantity and selling price/);
  assert.equal(calls.length, 0);
});

test('unreadable files fail before reaching the provider', async () => {
  const data = (mime, value) => `data:${mime};base64,${Buffer.from(value).toString('base64')}`;
  for (const fileBase64 of [data('application/pdf', 'invalid PDF'), data('image/png', 'invalid image'),
    data('text/csv', '  '), data('text/csv', Buffer.from([255, 0]))]) {
    const response = await post('vision', 'owner', { fileBase64 });
    assert.equal(response.status, 422);
  }
  assert.equal(calls.length, 0);
});

test('a slow text model fails over once with the same structured output constraints', async () => {
  providerOverride = payload => {
    if (calls.length === 1) throw new DOMException('timeout', 'TimeoutError');
    return completion(JSON.stringify(fulfill(payload)));
  };
  const response = await post('extract', 'owner');
  assert.equal(response.status, 200);
  assert.equal(calls.length, 2);
  assert.notEqual(calls[0].model, calls[1].model);
  assert.deepEqual(calls[0].response_format, calls[1].response_format);
  assert.deepEqual(calls[0].messages, calls[1].messages);
});

test('a provider timeout preserves local chat and returns controlled failures without leaking input', async () => {
  providerOverride = () => { throw new DOMException('secret provider request', 'TimeoutError'); };
  for (const route of ['tax', 'extract', 'insights', 'vision']) {
    const response = await post(route, 'owner');
    assert.equal(response.status, 504, route);
    const result = await response.json();
    assert.match(result.error, /timed out/);
    assert.doesNotMatch(result.error, /secret/);
  }
  assert.match((await (await post('chat', 'owner')).json()).reply, /Cloud AI is temporarily unavailable/);
  const count = calls.length;
  assert.equal((await post('chat', 'owner', { message: 'Who owes me money?' })).status, 200);
  assert.equal(calls.length, count);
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

test('tax questions cannot attach a catalogue or prior messages', async () => {
  for (const patch of [{ history: [{ role: 'user', parts: [{ text: 'Private' }] }] }, { context: {} }]) {
    assert.equal((await post('tax', 'owner', patch)).status, 400);
  }
  assert.equal(calls.length, 0);
  assert.equal((await post('tax', 'owner')).status, 200);
  assert.deepEqual(calls[0].messages.slice(1), [{ role: 'user', content: inputs.tax.message }]);
});

test('insights require consent and send only the reviewed aggregate', async () => {
  for (const patch of [{ consent: false }, { consent: undefined },
    { totals: { ...inputs.insights.totals, partyName: 'Private' } }]) {
    assert.equal((await post('insights', 'owner', patch)).status, 400);
  }
  assert.equal(calls.length, 0);
  assert.equal((await post('insights', 'owner')).status, 200);
  assert.deepEqual(JSON.parse(calls[0].messages[1].content), inputs.insights.totals);
});

test('cloud chat needs a separate opt-in to include business context and history', async () => {
  const data = {
    context: { businessName: 'PrivateFixture', parties: [{ name: 'ExampleBuyer', type: 'customer', currentBalance: 22 }] },
    history: [{ role: 'model', parts: [{ text: 'PriorFixture' }] }],
  };
  for (const shareWorkspace of [undefined, false, true]) {
    assert.equal((await post('chat', 'owner', { ...data, shareWorkspace })).status, 200);
    const payload = JSON.stringify(calls.at(-1));
    for (const marker of ['PrivateFixture', 'ExampleBuyer', 'PriorFixture']) {
      assert.equal(payload.includes(marker), shareWorkspace === true);
    }
  }
  assert.equal(calls.length, 3);
});

test('personal cloud opt-out and pending deletion stop every provider before quota consumption', async () => {
  const privacy = db.collection('_accountPrivacy').doc('owner');
  const environment = await initializeTestEnvironment({ projectId });
  try {
    for (const settings of [{ cloud: false }, { cloud: true, deletion: { status: 'pending' } }]) {
      await privacy.set(settings);
      for (const route of Object.keys(handlers)) assert.equal((await post(route, 'owner')).status, 403);
    }
    assert.equal((await db.doc('_aiRequestLimits/owner').get()).exists, false);
    assert.equal(calls.length, 0);
    const own = environment.authenticatedContext('owner').firestore().doc('_accountPrivacy/owner');
    await assertFails(own.get());
    await assertFails(own.set({ cloud: true }));
    await assertFails(environment.authenticatedContext('viewer').firestore().doc('_accountPrivacy/owner').get());
    await privacy.set({ cloud: true });
    assert.equal((await post('chat', 'owner')).status, 200);
  } finally {
    await privacy.delete();
    await environment.cleanup();
  }
});
