import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
const purchases = process.argv[2] === 'purchases';
const projectId = purchases ? 'demo-udyammitra-purchases-load' : 'demo-udyammitra-sales-load';
assert.equal(process.env.GCLOUD_PROJECT, projectId);
const hooks = registerHooks({
  resolve(name, context, resolve) {
    return resolve(name.startsWith('@/') ? new URL('../../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { prepareSalesIndex, readSalesTotals, searchInvoices } = await import('../../lib/sales/salesIndex.ts');
const { preparePurchases, readPurchaseTotals } = await import('../../lib/purchases/purchaseIndex.ts');
const { reserveNumber } = await import('../../lib/transactions/documentNumber.ts');
const app = initializeApp({ projectId });
const db = getFirestore(app);
const business = db.collection('businesses').doc();
const ledger = business.collection('transactions');
const size = 10000;
const parallel = 10;
const elapsed = start => Math.round(performance.now() - start);
try {
  const start = performance.now();
  for (let offset = 0; offset < size; offset += 250) {
    const batch = db.batch();
    for (let i = offset; i < offset + 250; i++) {
      const number = 'INV-' + String(i).padStart(5, '0');
      batch.create(ledger.doc(number), {
        number, type: purchases ? 'purchase_invoice' : 'sale_invoice', date: '2026-12-12', status: 'partially_paid',
        partyName: (purchases ? 'Sample Vendor ' : 'Sample Buyer ') + (i % 100),
        partyId: 'party-' + i % 100, taxAmountTotal: 10.02, amountPaid: 20.11, grandTotal: 100.22,
      });
    }
    await batch.commit();
  }
  console.log('seed', size, elapsed(start), 'ms');
  const indexing = performance.now();
  for (let i = 0; i <= size / 50; i++) {
    const ready = await db.runTransaction(tx => purchases ? preparePurchases(tx, business, true) : prepareSalesIndex(tx, business));
    assert.equal(ready, i === size / 50);
    if (i % 50 === 0) console.log('indexed', i * 50, elapsed(indexing), 'ms');
  }
  const totals = async () => {
    if (purchases) {
      const { vendors, ...amounts } = await readPurchaseTotals(business, '2026-12');
      assert.deepEqual(amounts, { net: 1002200, tax: 100200, due: 801100 });
      assert.deepEqual(vendors.map(row => row.amount), [8011, 8011, 8011]);
      return;
    }
    assert.deepEqual(await readSalesTotals(business, '2026-12'),
    { sales: 1002200, received: 201100, due: 801100 });
  };
  const broad = async () => {
    const result = await searchInvoices(business, purchases ? 'sample vendor' : 'sample buyer', undefined, purchases, { compact: true });
    assert.equal(result.rows.length, 50);
    assert.equal(result.rows[0].id, 'INV-09999');
    assert.ok(result.next);
  };
  const exact = async i => {
    const id = 'INV-' + String(i * 97).padStart(5, '0');
    const result = await searchInvoices(business, id.toLowerCase(), undefined, purchases, { exact: true, compact: true });
    assert.deepEqual(result.rows.map(row => row.id), [id]);
    assert.equal(result.rows[0].grandTotal, 100.22);
  };
  const duplicate = async i => {
    const row = { number: 'inv-' + String(i * 97).padStart(5, '0'), date: '2026-12-13', partyId: 'party-' + i * 97 % 100 };
    await assert.rejects(db.runTransaction(tx => reserveNumber(tx, business, 'other-' + i, row, purchases)),
      error => error.status === 409 && /financial year/.test(error.message));
  };
  // Keep a distinct measurement for the original substring path on number-shaped input.
  const substring = async i => {
    const id = 'INV-' + String(i * 97).padStart(5, '0');
    const result = await searchInvoices(business, id.toLowerCase(), undefined, purchases, { compact: true });
    assert.deepEqual(result.rows.map(row => row.id), [id]);
  };
  const runs = [totals, exact, broad, duplicate, substring];
  {
    const prefix = purchases ? 'sample vendor ' : 'sample buyer ';
    // Use distinct searches to measure independent reads in addition to the
    // shared broad query. Verify the whole page, including prefix collisions.
    runs.push(async function distinctCustomers(i) {
      const term = prefix + i;
      const result = await searchInvoices(business, term, undefined, purchases, { compact: true });
      const expected = [];
      for (let j = size - 1; j >= 0 && expected.length < 50; j--) {
        if ((prefix + j % 100).includes(term)) expected.push('INV-' + String(j).padStart(5, '0'));
      }
      assert.deepEqual(result.rows.map(row => row.id), expected);
      assert.ok(result.next);
    });
  }
  if (!purchases) {
    const { collections } = await import('../../lib/collections/manage.ts');
    await business.set({ ownerId: 'load-owner' });
    const list = after => collections(db, 'load-owner', { businessId: business.id, action: 'list', filter: 'all', after });
    const start = performance.now();
    let first = await list();
    for (let i = 0; first.indexing && i < 110; i++) first = await list();
    assert.equal(first.rows.length, 20);
    assert.equal(first.rows[0].id, 'INV-00000');
    assert.ok(first.after);
    console.log('collections preparation', size, elapsed(start), 'ms');
    runs.push(async function collectionPage() {
      const result = await list(first.after);
      assert.equal(result.rows.length, 20);
      assert.equal(result.rows[0].id, 'INV-00020');
      assert.ok(result.rows.every(row => row.paise === 8011));
    });
  }
  if (purchases) {
    // Simulate a legacy workspace with newer bills mixed into the old index.
    const { FieldValue } = await import('firebase-admin/firestore');
    const marker = business.collection('_purchaseTotals').doc('progress');
    const index = business.collection('_purchaseIndex');
    for (let start = 0; start < size; start += 400) {
      const batch = db.batch();
      for (let i = start; i < Math.min(size, start + 400); i += 2) {
        batch.update(index.doc('INV-' + String(i).padStart(5, '0')), {
          tokens: FieldValue.delete(), searchFormat: FieldValue.delete(), terms: ['sample'],
        });
      }
      await batch.commit();
    }
    await marker.update({ searchReady: FieldValue.delete() });
    const began = performance.now();
    const advance = () => db.runTransaction(tx => preparePurchases(tx, business, true));
    assert.equal(await advance(), false);
    await Promise.all([totals(), exact(0), advance(), advance()]);
    assert.equal((await marker.get()).get('searchAfter'), 'INV-00224');
    for (let step = 0; step < size && !await advance(); step += 75) {
      assert.ok(step < size - 75, 'search upgrade stalled');
    }
    assert.equal((await marker.get()).get('searchReady'), true);
    assert.equal((await marker.get()).get('searchAfter'), undefined);
    await totals();
    await substring(0);
    console.log('mixed legacy upgrade', size, elapsed(began), 'ms');
  }
  for (const run of runs) {
    const times = [];
    const begin = performance.now();
    await Promise.all(Array.from({ length: parallel }, async (_, worker) => {
      for (let n = 0; n < 10; n++) {
        const at = performance.now();
        await run(n * parallel + worker);
        times.push(elapsed(at));
      }
    }));
    times.sort((a, b) => a - b);
    console.log(run.name, { parallel, requests: times.length, p50ms: times[49], p95ms: times[94], totalMs: elapsed(begin) });
  }
} finally {
  await deleteApp(app);
  hooks.deregister();
}
