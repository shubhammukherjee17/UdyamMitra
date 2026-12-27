import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { before, after, test } from 'node:test';
import { deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const projectId = 'demo-udyammitra-auth-test';
for (const key of ['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST']) {
  assert.match(process.env[key] ?? '', /^127\.0\.0\.1:\d+$/);
}
process.env.FIREBASE_PROJECT_ID = projectId;
const aliases = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier.startsWith('@/') ? new URL(`../../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context);
  },
});
const { GET, PUT, DELETE } = await import('../../app/api/expenses/receipt/route.ts');
const { POST: POST_EXPENSE } = await import('../../app/api/expenses/route.ts');
const { getFirebaseAdmin } = await import('../../lib/firebase/admin.ts');
const { receiptBucket, receiptStoragePath } = await import('../../lib/expenses/receiptStorage.ts');
const { receiptMaxBytes } = await import('../../lib/expenses/receipt.ts');
const app = getFirebaseAdmin();
const db = getFirestore(app);
const bucket = receiptBucket(app);
const workspace = db.collection('businesses').doc();
const other = db.collection('businesses').doc();
const expense = workspace.collection('expenses').doc('rent');
const otherExpense = other.collection('expenses').doc(expense.id);
const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
const tokens = {};
const pdfName = 'Rent receipt ₹.pdf';

before(async () => {
  const batch = db.batch();
  for (const actor of ['owner', 'editor', 'viewer', 'revoked', 'billing', 'outsider']) {
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=synthetic`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `expense-receipt-${actor}@example.test`, password: 'Synthetic-Test-Only', returnSecureToken: true }),
    });
    assert.equal(response.status, 200);
    const { idToken, localId } = await response.json();
    tokens[actor] = idToken;
    if (actor === 'owner' || actor === 'outsider') batch.set(actor === 'owner' ? workspace : other, { ownerId: localId });
    else batch.set(workspace.collection('members').doc(localId), {
      status: actor === 'revoked' ? 'revoked' : 'active',
      permissions: actor === 'billing' ? { sales: 'edit' } : { expenses: actor === 'viewer' ? 'view' : 'edit' },
    });
  }
  const source = { amount: 100, date: '2026-12-01T00:00:00.000Z', categoryName: 'Rent', paymentMethod: 'cash' };
  batch.set(expense, source);
  batch.set(otherExpense, source);
  await batch.commit();
});

after(async () => { await deleteApp(app); aliases.deregister(); });

function send(method, { actor = 'editor', businessId = workspace.id, receiptId, contents = pdf, name = pdfName, type = 'application/pdf' } = {}) {
  const query = new URLSearchParams({ businessId, expenseId: expense.id });
  if (receiptId) query.set('receiptId', receiptId);
  return { GET, PUT, DELETE }[method](new Request(`http://localhost/api/expenses/receipt?${query}`, {
    method, headers: {
      ...(actor ? { Authorization: `Bearer ${tokens[actor]}` } : {}),
      ...(method === 'PUT' ? { 'X-Receipt-Name': encodeURIComponent(name), 'Content-Type': type } : {}),
    },
    body: method === 'PUT' ? contents : undefined,
  }));
}

test('private Firestore receipts handle a full-size file, retry, corruption and cleanup', async () => {
  const previous = process.env.RECEIPT_BACKEND;
  process.env.RECEIPT_BACKEND = 'firestore';
  try {
    const contents = Buffer.concat([pdf, Buffer.alloc(4 * 1024 * 1024 - pdf.length, 97)]);
    const saved = await send('PUT', { contents });
    assert.equal(saved.status, 200, await saved.clone().text());
    const receiptId = (await saved.json()).receipt.id;
    assert.equal((await (await send('PUT', { contents })).json()).receipt.id, receiptId);
    assert.equal((await send('GET', { receiptId, actor: 'outsider' })).status, 403);
    assert.deepEqual(Buffer.from(await (await send('GET', { receiptId })).arrayBuffer()), contents);
    const objects = workspace.collection('_receiptObjects');
    const docs = await objects.get();
    assert.equal(docs.size, 7);
    await docs.docs.find(d => d.id.endsWith('-0')).ref.update({ bytes: Buffer.from('damaged') });
    assert.equal((await send('GET', { receiptId })).status, 409);
    assert.equal((await send('DELETE', { receiptId })).status, 200);
    assert.equal((await objects.get()).size, 0);
  } finally {
    if (previous === undefined) delete process.env.RECEIPT_BACKEND;
    else process.env.RECEIPT_BACKEND = previous;
  }
});

test('disabled uploads return before creating an attachment or opening the bucket', async () => {
  const previous = process.env.NEXT_PUBLIC_RECEIPT_UPLOADS_ENABLED;
  try {
    process.env.NEXT_PUBLIC_RECEIPT_UPLOADS_ENABLED = 'false';
    assert.equal((await send('PUT', { actor: null })).status, 401);
    assert.equal((await send('PUT')).status, 503);
    assert.equal((await expense.get()).get('receiptAttachment'), undefined);
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_RECEIPT_UPLOADS_ENABLED;
    else process.env.NEXT_PUBLIC_RECEIPT_UPLOADS_ENABLED = previous;
  }
});

test('receipt uploads, verified downloads, and removal recover safely and enforce expense permissions', async t => {
  for (const [actor, status] of [[null, 401], ['viewer', 403], ['revoked', 403], ['billing', 403], ['outsider', 403]]) {
    assert.equal((await send('PUT', { actor })).status, status);
  }
  assert.equal((await send('PUT', { businessId: other.id })).status, 403);
  assert.equal((await send('PUT', { contents: Buffer.from('<html>Not a receipt</html>') })).status, 400);
  assert.equal((await send('PUT', { name: '../rent.pdf' })).status, 400);
  assert.equal((await send('PUT', { name: 'rent.png' })).status, 400);
  assert.equal((await send('PUT', { type: 'image/png' })).status, 400);
  assert.equal((await send('PUT', { contents: Buffer.alloc(receiptMaxBytes + 1) })).status, 413);
  assert.equal((await expense.get()).get('receiptAttachment'), undefined);

  const proto = Object.getPrototypeOf(bucket.file('not-an-expense-object'));
  const save = t.mock.method(proto, 'save', async () => { throw new Error('Simulated Storage upload failure'); });
  assert.equal((await send('PUT')).status, 503);
  save.mock.restore();
  const pending = (await expense.get()).get('receiptAttachment');
  assert.equal(pending.state, 'pending');
  assert.equal(pending.lease, undefined);
  assert.equal((await send('GET', { receiptId: pending.id })).status, 404);

  const originalSave = proto.save;
  const saveCount = t.mock.method(proto, 'save', function (...args) { return originalSave.apply(this, args); });
  const concurrent = await Promise.all([send('PUT'), send('PUT')]);
  assert.ok(concurrent.every(response => response.ok || response.status === 409));
  assert.equal(saveCount.mock.callCount(), 1);
  saveCount.mock.restore();
  const result = concurrent.find(response => response.ok);
  assert.equal(result.status, 200, await result.clone().text());
  const { receipt } = await result.json();
  assert.deepEqual(receipt, { id: pending.id, name: pdfName, contentType: 'application/pdf', size: pdf.length, state: 'ready' });
  assert.equal((await (await send('PUT')).json()).receipt.id, receipt.id);
  assert.equal((await send('PUT', { name: 'different.pdf' })).status, 409);
  const file = bucket.file(receiptStoragePath(workspace.id, expense.id, receipt.id));
  const [metadata] = await file.getMetadata();
  assert.equal(metadata.metadata?.firebaseStorageDownloadTokens, undefined);
  assert.equal((await send('GET', { receiptId: receipt.id, actor: 'outsider' })).status, 403);
  assert.equal((await send('GET', { receiptId: receipt.id, actor: 'revoked' })).status, 403);
  assert.equal((await send('GET', { receiptId: receipt.id, actor: 'billing' })).status, 403);
  assert.equal((await send('GET', { receiptId: receipt.id, businessId: other.id })).status, 403);
  assert.equal((await send('GET', { receiptId: receipt.id, businessId: other.id, actor: 'outsider' })).status, 404);
  const download = await send('GET', { receiptId: receipt.id, actor: 'viewer' });
  assert.equal(download.status, 200);
  assert.equal(download.headers.get('cache-control'), 'private, no-store');
  assert.match(download.headers.get('content-disposition'), /^attachment;/);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), pdf);
  assert.equal((await send('DELETE', { receiptId: receipt.id, actor: 'viewer' })).status, 403);
  const removeExpense = () => POST_EXPENSE(new Request('http://localhost/api/expenses', {
    method: 'POST', headers: { Authorization: `Bearer ${tokens.owner}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'remove', businessId: workspace.id, expenseIds: [expense.id] }),
  }));
  assert.equal((await removeExpense()).status, 409);

  const remove = t.mock.method(proto, 'delete', async () => { throw new Error('Simulated Storage removal failure'); });
  assert.equal((await send('DELETE', { receiptId: receipt.id })).status, 503);
  remove.mock.restore();
  assert.equal((await expense.get()).get('receiptAttachment.state'), 'deleting');
  assert.equal((await send('GET', { receiptId: receipt.id })).status, 404);
  assert.equal((await send('DELETE', { receiptId: receipt.id })).status, 200);
  assert.equal((await send('DELETE', { receiptId: receipt.id })).status, 200);
  assert.equal((await file.exists())[0], false);
  assert.equal((await expense.get()).get('receiptAttachment'), undefined);
  assert.equal((await removeExpense()).status, 200);
});
