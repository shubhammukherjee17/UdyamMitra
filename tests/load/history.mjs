import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const projectId = 'demo-udyammitra-history-load';
assert.equal(process.env.GCLOUD_PROJECT, projectId);
assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
const hooks = registerHooks({
  resolve(name, context, resolve) {
    return resolve(name.startsWith('@/') ? new URL('../../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { control } = await import('../../lib/finance/control.ts');
const app = initializeApp({ projectId });
const db = getFirestore(app);
const business = db.collection('businesses').doc();
const events = business.collection('_financialHistory');
const actor = 'owner';
const request = data => control(business, actor, { businessId: business.id, ...data });
try {
  await business.create({ ownerId: actor });
  for (let offset = 0; offset < 10000; offset += 250) {
    const batch = db.batch();
    for (let n = offset; n < offset + 250; n++) {
      batch.create(events.doc(), { actor, action: 'Edited sale', reference: 'sale' + n, label: 'S-' + n,
        at: new Date(Date.UTC(2026, 0, 1) + Math.floor(n / 100)).toISOString(),
        before: { amountPaid: 0 }, after: { amountPaid: 10, items: [{ name: 'Example', quantity: 2 }] } });
    }
    await batch.commit();
  }
  const start = performance.now();
  const seen = new Set();
  let after;
  for (let page = 0; page < 12; page++) {
    const result = await request({ action: 'list', after });
    assert.equal(result.rows.length, 25);
    for (const row of result.rows) {
      assert.equal('before' in row || 'after' in row, false);
      assert.ok(!seen.has(row.id));
      seen.add(row.id);
    }
    after = result.next;
  }
  console.log('10,000 events, 12 pages with tied timestamps, unique rows', seen.size, 'ms', Math.round(performance.now() - start));
  const lock = { action: 'period', through: '2025-01-01', revision: 0, reason: 'Close verified period', requestId: randomUUID() };
  const results = await Promise.all(Array.from({ length: 5 }, () => request(lock)));
  assert.ok(results.every(result => result.ok));
  assert.equal((await events.where('reference', '==', 'period').get()).size, 1);
  console.log('Five simultaneous retries, one lock and one audit version');
} finally {
  await deleteApp(app);
  hooks.deregister();
}
