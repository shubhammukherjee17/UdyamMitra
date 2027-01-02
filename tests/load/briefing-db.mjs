import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const projectId = 'demo-udyammitra-briefing-load';
assert.equal(process.env.GCLOUD_PROJECT, projectId);
assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
const hooks = registerHooks({
  resolve(name, context, resolve) {
    return resolve(name.startsWith('@/') ? new URL('../../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { briefingSettings, deliverBriefing } = await import('../../lib/reminders/briefingRunner.ts');
const app = initializeApp({ projectId });
const db = getFirestore(app);
const shop = db.collection('businesses').doc();
const count = 10000;
const now = Date.parse('2027-01-01T02:00Z');
try {
  await shop.set({ ownerId: 'test' });
  for (let start = 0; start < count; start += 400) {
    const batch = db.batch();
    for (let i = start; i < start + 400; i++) {
      batch.set(shop.collection('transactions').doc(String(i)), {
        type: 'sale_invoice', status: 'partially_paid', date: '2026-12-31', dueDate: '2027-01-01',
        grandTotal: 118, amountPaid: 18, subTotal: 100, discountTotal: 10, items: [{ itemId: 'unused' }],
      });
    }
    await batch.commit();
  }
  const settings = action => briefingSettings(shop, 'test', action, undefined, now);
  await settings('enable');
  const start = performance.now();
  const deliver = () => deliverBriefing(shop, now, Date.now() + 20000, 'test');
  const results = await Promise.all([deliver(), deliver(), deliver()]);
  assert.equal(results.filter(r => r.status === 'pending').length, 1);
  let inbox = await settings('inbox');
  assert.equal(inbox.editions.length, 0);
  let visits = 1;
  while (inbox.pending && visits < 10) {
    await deliver();
    visits++;
    inbox = await settings('inbox');
  }
  assert.equal(inbox.editions.length, 1);
  const [edition] = inbox.editions;
  assert.equal(edition.sales, count * 9000);
  assert.equal(edition.due, count * 10000);
  assert.equal(edition.saleCount, count);
  console.log({ count, visits, ms: Math.round(performance.now() - start) });
} finally {
  hooks.deregister();
  await deleteApp(app);
}
