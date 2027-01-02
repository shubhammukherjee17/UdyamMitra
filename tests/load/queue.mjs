import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const projectId = 'demo-udyammitra-queue-load';
assert.equal(process.env.GCLOUD_PROJECT, projectId);
assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
const hooks = registerHooks({
  resolve(name, context, resolve) {
    return resolve(name.startsWith('@/') ? new URL('../../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { runReminderQueue, reminderMetrics } = await import('../../lib/reminders/runner.ts');
const app = initializeApp({ projectId });
const db = getFirestore(app);
const now = Date.parse('2027-01-01T01:00Z');
const businesses = process.argv.includes('--stress') ? 10000 : 1000;
const extra = 350;
const preferences = { invoices: true, stock: false, leadDays: 3, timeZone: 'Asia/Kolkata' };
const invoice = { type: 'sale_invoice', status: 'unpaid', dueDate: '2027-01-01',
  date: '2026-12-31', subTotal: 100, grandTotal: 118, amountPaid: 0 };
const shop = i => db.collection('businesses').doc('shop-' + i);
try {
  for (let i = 0; i < businesses; i += 100) {
    const batch = db.batch();
    for (let j = i; j < i + 100; j++) {
      const ref = shop(j);
      batch.set(ref, { ownerId: ref.id });
      batch.set(ref.collection('_reminderSchedules').doc('in-app'), { preferences, wakeAt: now - 1 });
      batch.set(ref.collection('transactions').doc('sale'), { ...invoice, number: ref.id });
      if (j % 50 === 0) batch.set(ref.collection('_reminderSchedules').doc('owner-daily'),
        { owner: ref.id, editions: [], wakeAt: now });
    }
    await batch.commit();
  }
  const batch = db.batch();
  for (let i = 0; i < extra; i++) {
    batch.set(shop(0).collection('transactions').doc(String(i)), { ...invoice, number: shop(0).id });
  }
  await batch.commit();
  assert.equal((await runReminderQueue(db, now, Date.now() - 1)).backlog, true);
  const start = performance.now();
  const metrics = reminderMetrics();
  let passes = 0, delivered = 0;
  for (; passes < 10;) {
    const run = await runReminderQueue(db, now + passes, Date.now() + 42000, metrics);
    passes++;
    console.log({ passes, ...run });
    assert.equal(run.failed, 0);
    delivered += run.delivered;
    if (!run.backlog) break;
  }
  const ms = Math.round(performance.now() - start);
  assert.equal(delivered, businesses + extra + businesses / 50);
  assert.equal(metrics.alertWrites, businesses + extra);
  assert.equal(metrics.sourceReads, businesses + extra + 2 * (extra + businesses / 50));
  assert.equal((await runReminderQueue(db, now + passes)).checked, 0);
  const alerts = await db.collectionGroup('reminder_alerts').get();
  assert.equal(alerts.size, businesses + extra);
  const seen = new Set();
  for (const alert of alerts.docs) {
    const id = alert.ref.parent.parent.id;
    assert.equal(alert.get('title'), 'Due today · Invoice ' + id);
    seen.add(id);
  }
  assert.equal(seen.size, businesses);
  const jobs = await db.collectionGroup('_reminderSchedules').get();
  let editions = 0;
  for (const job of jobs.docs) {
    assert.equal(job.get('lease'), undefined);
    if (job.id !== 'owner-daily') continue;
    const saved = job.get('editions');
    assert.equal(saved.length, 1);
    assert.equal(saved[0].saleCount, job.get('owner') === 'shop-0' ? extra + 1 : 1);
    editions++;
  }
  assert.equal(editions, businesses / 50);
  console.log({ businesses, passes, ms, ...metrics });
} finally {
  hooks.deregister();
  await deleteApp(app);
}
