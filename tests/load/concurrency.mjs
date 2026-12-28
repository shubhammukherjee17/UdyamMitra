import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const projectId = 'demo-udyammitra-concurrency';
assert.equal(process.env.GCLOUD_PROJECT, projectId);
assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
const hooks = registerHooks({ resolve(name, context, next) {
  return next(name.startsWith('@/') ? new URL('../../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
} });
const { saveInvoice } = await import('../../lib/sales/saveInvoice.ts');
const { savePurchaseBill } = await import('../../lib/purchases/saveBill.ts');
const { recordPayment } = await import('../../lib/sales/recordPayment.ts');
const { readSalesTotals, prepareSalesIndex } = await import('../../lib/sales/salesIndex.ts');
const { readPurchaseTotals, preparePurchases } = await import('../../lib/purchases/purchaseIndex.ts');
const app = initializeApp({ projectId });
const db = getFirestore(app);
const time = () => Math.round(performance.now());
const actor = 'owner';
const date = '2026-12-01';
const month = date.slice(0, 7);
const failures = [];

async function seed(stock, legacy = false) {
  const ref = db.collection('businesses').doc();
  const batch = db.batch();
  batch.create(ref, { ownerId: actor });
  batch.create(ref.collection('items').doc('rice'), { name: 'Rice', type: 'product', purchasePrice: 2, currentStock: stock });
  batch.create(ref.collection('items').doc('service'), { name: 'Delivery', type: 'service', purchasePrice: 0 });
  if (legacy) {
    batch.create(ref.collection('transactions').doc('old'), {
      type: 'sale_invoice', number: 'OLD', date: '2025-01-01', status: 'paid', grandTotal: 0, amountPaid: 0,
    });
  }
  await batch.commit();
  for (const prepare of [prepareSalesIndex, preparePurchases]) {
    assert.equal(await db.runTransaction(tx => prepare(tx, ref)), true);
  }
  return ref;
}

function input(ref, number, itemId = 'rice') {
  return { requestId: randomUUID(), businessId: ref.id, number, partyId: 'walk-in', date, amountPaid: 0,
    items: [{ itemId, quantity: 1, rate: 100, discount: 0, taxRate: 0 }] };
}

async function burst(label, count, expected, task, conflict) {
  const latencies = [];
  const start = time();
  const results = await Promise.allSettled(Array.from({ length: count }, async (_, i) => {
    const at = time();
    try { return await task(i); }
    finally { latencies.push(time() - at); }
  }));
  const success = results.filter(r => r.status === 'fulfilled');
  const errors = results.filter(r => r.status === 'rejected').map(r => r.reason);
  const unexpected = errors.filter(e => e.status !== 409 || !conflict?.test(e.message));
  latencies.sort((a,b) => a - b);
  console.log(label, { count, success: success.length, conflicts: errors.length - unexpected.length,
    unexpected: unexpected.length, p95ms: latencies[Math.ceil(count * .95) - 1], elapsedMs: time() - start });
  if (unexpected.length) console.log('first error', unexpected[0].message.slice(0, 150));
  if (unexpected.length || success.length !== expected) failures.push(label);
  return success.map(r => r.value);
}

try {
  const hot = await seed(8);
  const invoices = await burst('last stock', 16, 8, i => saveInvoice(db, actor, input(hot, 'S-' + i)), /stock/i);
  const inventory = hot.collection('items').doc('rice');
  assert.equal((await inventory.get()).get('currentStock'), 8 - invoices.length);
  assert.ok(invoices.length <= 8);
  assert.equal((await hot.collection('stock_adjustments').count().get()).data().count, invoices.length);
  const single = await seed(1);
  const sale = input(single, 'ONE');
  await burst('same request', 16, 16, () => saveInvoice(db, actor, sale));
  assert.equal((await single.collection('transactions').count().get()).data().count, 1);
  assert.equal((await single.collection('stock_adjustments').count().get()).data().count, 1);
  const pay = { businessId: single.id, invoiceId: sale.requestId, amount: 10 };
  const paid = await burst('balance race', 16, 10, () => recordPayment(db, actor, { ...pay, requestId: randomUUID() }), /paid|balance/i);
  assert.ok(paid.length <= 10);
  assert.equal((await single.collection('transactions').doc(sale.requestId).get()).get('amountPaid'), paid.length * 10);
  assert.equal((await single.collection('transactions').count().get()).data().count, 1 + paid.length);
  assert.deepEqual(await readSalesTotals(single, month), { sales: 100, received: paid.length * 10, due: 100 - paid.length * 10 });
  const same = await seed(0);
  await burst('number race', 12, 1, () => saveInvoice(db, actor, input(same, 'UNIQUE', 'service')), /number/i);
  assert.equal((await same.collection('transactions').count().get()).data().count, 1);
  const bill = input(same, 'V-1');
  await burst('bill replay', 12, 12, () => savePurchaseBill(db, actor, bill));
  assert.equal((await same.collection('items').doc('rice').get()).get('currentStock'), 1);
  const payment = { businessId: same.id, invoiceId: bill.requestId, amount: 60, requestId: randomUUID() };
  await burst('supplier replay', 12, 12, () => recordPayment(db, actor, payment, true));
  assert.equal((await readPurchaseTotals(same, month)).due, 40);
  assert.equal((await same.collection('transactions').count().get()).data().count, 3);
  const tenants = await Promise.all(Array.from({ length: 8 }, () => seed(0)));
  const start = time();
  await burst('independent tenants', 32, 32, async worker => {
    const tenant = tenants[worker % tenants.length];
    for (let i = 0; i < 10; i++) {
      await saveInvoice(db, actor, input(tenant, 'DOC-' + Math.floor(worker / tenants.length) + '-' + i, 'service'));
    }
  });
  console.log('320 invoices across 8 workspaces', time() - start, 'ms');
  for (const tenant of tenants) {
    assert.deepEqual(await readSalesTotals(tenant, month), { sales: 4000, received: 0, due: 4000 });
    for (const key of ['transactions', '_financialHistory', 'business_audit', '_saleRequests']) {
      assert.equal((await tenant.collection(key).count().get()).data().count, 40, key);
    }
  }
  const older = await Promise.all(Array.from({ length: 4 }, () => seed(0, true)));
  await burst('migrated workspaces', 16, 16, i =>
    saveInvoice(db, actor, input(older[i % 4], 'M-' + Math.floor(i / 4), 'service')));
  for (const tenant of older) {
    assert.equal((await readSalesTotals(tenant, month)).sales, 400);
    await assert.rejects(saveInvoice(db, actor, { ...input(tenant, 'old', 'service'), date: '2025-01-02' }),
      e => e.status === 409 && /number/.test(e.message));
  }
  // Separate SDK clients cannot share a process-local queue. Firestore must still arbitrate.
  const second = initializeApp({ projectId }, 'independent-client');
  try {
    const other = getFirestore(second);
    const shared = await seed(1);
    const winners = await burst('two clients last unit', 2, 1, i =>
      saveInvoice(i ? db : other, actor, input(shared, 'R-' + i)), /stock/i);
    assert.equal((await shared.collection('items').doc('rice').get()).get('currentStock'), 0);
    const invoiceId = winners[0].invoice.id;
    await burst('two clients final payment', 2, 1, i => recordPayment(i ? db : other, actor,
      { businessId: shared.id, invoiceId, requestId: randomUUID(), amount: 100 }), /paid|balance/i);
    assert.deepEqual(await readSalesTotals(shared, month), { sales: 100, received: 100, due: 0 });
    assert.equal((await shared.collection('transactions').count().get()).data().count, 2);
  } finally { await deleteApp(second); }
  const mixed = await Promise.all(Array.from({ length: 25 }, () => seed(20)));
  const times = [];
  const begin = time();
  await burst('mixed workers', 100, 100, async worker => {
    const tenant = mixed[worker % mixed.length];
    for (let i = 0; i < 10; i++) {
      const save = (i + worker) % 2 ? saveInvoice : savePurchaseBill;
      const at = time();
      await save(db, actor, input(tenant, 'MX-' + worker + '-' + i));
      times.push(time() - at);
    }
  });
  times.sort((a,b) => a - b);
  console.log('mixed postings', { completed: times.length, p50ms: times[499], p95ms: times[949],
    p99ms: times[989], durationMs: time() - begin });
  assert.equal(times.length, 1000);
  for (const tenant of mixed) {
    const product = await tenant.collection('items').doc('rice').get();
    assert.equal(product.get('currentStock'), 20);
    assert.equal(product.get('stockRevision'), 40);
    assert.deepEqual(await readSalesTotals(tenant, month), { sales: 2000, received: 0, due: 2000 });
    const purchased = await readPurchaseTotals(tenant, month);
    assert.equal(purchased.net, 2000);
    assert.equal(purchased.due, 2000);
    assert.equal(purchased.vendors[0].amount, 2000);
    for (const key of ['transactions', 'stock_adjustments', '_financialHistory', 'business_audit', '_documentNumbers']) {
      assert.equal((await tenant.collection(key).count().get()).data().count, 40, key);
    }
  }
  assert.deepEqual(failures, []);
} finally { await deleteApp(app); hooks.deregister(); }
