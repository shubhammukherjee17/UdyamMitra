import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteObject, getBytes, getDownloadURL, listAll, ref, uploadBytes } from 'firebase/storage';
import { doc, setDoc } from 'firebase/firestore';

const projectId = 'demo-udyammitra-rbac-test';
const path = 'expense-receipts/workspace/expense/synthetic';
const contents = new Uint8Array([37, 80, 68, 70, 45, 49]);
let environment;

before(async () => {
  const host = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
  assert.match(host ?? '', /^127\.0\.0\.1:\d+$/);
  environment = await initializeTestEnvironment({
    projectId,
    storage: { rules: readFileSync(new URL('../../storage.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: Number(host.split(':')[1]) },
  });
  await environment.withSecurityRulesDisabled(context =>
    uploadBytes(ref(context.storage(`gs://${projectId}.appspot.com`), path), contents, { contentType: 'application/pdf' }),
  );
});

after(async () => { await environment?.cleanup(); });

test('shared files require active membership even for a revoked administrator', async () => {
  const workspace = 'businesses/storage-fixture';
  await environment.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, workspace), { ownerId: 'asset-owner' });
    await setDoc(doc(db, workspace + '/members/active'), { status: 'active', role: 'staff' });
    await setDoc(doc(db, workspace + '/members/former'), { status: 'revoked', role: 'admin' });
  });
  const file = uid => ref(environment.authenticatedContext(uid).storage(`gs://${projectId}.appspot.com`), workspace + '/logo.png');
  await uploadBytes(file('asset-owner'), contents, { contentType: 'image/png' });
  await getBytes(file('active'));
  await assertFails(deleteObject(file('active')));
  await assertFails(getBytes(file('former')));
  await assertFails(uploadBytes(file('former'), contents, { contentType: 'image/png' }));
  await assertFails(deleteObject(file('former')));
  await deleteObject(file('asset-owner'));
});

test('storage clients cannot directly read, list, write, delete or mint download URLs for private receipts', async () => {
  for (const context of [environment.authenticatedContext('workspace-owner'), environment.unauthenticatedContext()]) {
    const storage = context.storage(`gs://${projectId}.appspot.com`);
    const file = ref(storage, path);
    await assertFails(getBytes(file));
    await assertFails(getDownloadURL(file));
    await assertFails(listAll(ref(storage, 'expense-receipts/workspace/expense')));
    await assertFails(uploadBytes(file, contents, { contentType: 'application/pdf' }));
    await assertFails(deleteObject(file));
  }
});

test('profile images are private to the owning user', async () => {
  const file = uid => ref(environment.authenticatedContext(uid).storage('gs://' + projectId + '.appspot.com'), 'users/alex/avatar');
  const own = file('alex');
  const other = file('other');
  await uploadBytes(own, contents, { contentType: 'image/png' });
  await getBytes(own);
  await assertFails(getBytes(other));
  await assertFails(getDownloadURL(other));
  await assertFails(uploadBytes(other, contents, { contentType: 'image/png' }));
  await assertFails(deleteObject(other));
  await assertFails(uploadBytes(own, contents, { contentType: 'image/svg+xml' }));
  await deleteObject(own);
});
