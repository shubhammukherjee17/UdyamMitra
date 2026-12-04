import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { assertFails, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteObject, getBytes, getDownloadURL, listAll, ref, uploadBytes } from 'firebase/storage';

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
