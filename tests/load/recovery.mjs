import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const projectId = 'demo-udyammitra-recovery-load';
assert.equal(process.env.GCLOUD_PROJECT, projectId);
assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
process.env.WORKSPACE_BACKUP_SECRET = randomBytes(32).toString('hex');
const hooks = registerHooks({
  resolve(name, context, resolve) {
    return resolve(name.startsWith('@/') ? new URL('../../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { manageRecovery } = await import('../../lib/workspace/recovery.ts');
const app = initializeApp({ projectId });
const db = getFirestore(app);
const business = db.collection('businesses').doc();
const uid = 'load-owner', id = randomUUID(), requestId = randomUUID();
const request = body => manageRecovery(db, uid, body, () => { throw Error('Unexpected bucket access'); });
const count = 10000;
const hash = createHash('sha256');
const now = () => Math.round(performance.now());
try {
  await db.doc('users/' + uid).create({ currentBusinessId: business.id });
  await business.create({ ownerId: uid, name: 'Test company' });
  for (let offset = 0; offset < count; offset += 250) {
    const batch = db.batch();
    for (let i = offset; i < offset + 250; i++) {
      const bytes = randomBytes(i === 0 ? 700000 : 512);
      hash.update(bytes);
      batch.create(business.collection('_financialHistory').doc(String(i).padStart(5, '0')), { bytes, index: i });
    }
    await batch.commit();
  }
  const start = now();
  let p = await request({ action: 'start', id, businessId: business.id });
  while (p.state !== 'ready') p = await request({ action: 'advance', id, index: p.frames });
  assert.equal(p.count, count);
  assert.ok(p.bytes > 4 * 1024 * 1024);
  console.log({ records: p.count, bytes: p.bytes, frames: p.frames, backupMs: now() - start });
  const begin = now();
  const restore = index => request({ action: 'restore', id, requestId, index });
  let status = await restore(0);
  status = await restore(status.next);
  assert.deepEqual(await restore(0), status);
  const frame = db.doc('_recoveryVault/' + uid + '/points/' + id + '/frames/' + status.next);
  const line = (await frame.get()).get('line');
  await frame.update({ line: line.slice(0, -6) });
  await assert.rejects(restore(status.next), error => error.status === 400);
  assert.equal((await db.collection('businesses').get()).size, 1);
  assert.equal((await db.doc('users/' + uid).get()).get('currentBusinessId'), business.id);
  await frame.update({ line });
  while (!status.businessId) status = await restore(status.next);
  assert.deepEqual(await restore(0), status);
  console.log({ restoreMs: now() - begin });
  const recovered = db.doc('businesses/' + status.businessId);
  const actual = createHash('sha256');
  let index = 0;
  for await (const doc of recovered.collection('_financialHistory').orderBy('index').stream()) {
    assert.equal(doc.get('index'), index++);
    actual.update(doc.get('bytes'));
  }
  assert.equal(index, count);
  assert.equal(actual.digest('hex'), hash.digest('hex'));
  console.log('All records and bytes match. Damaged frame blocked, checkpoint resumed, final retry deduplicated.');
} finally {
  await deleteApp(app);
  hooks.deregister();
}
