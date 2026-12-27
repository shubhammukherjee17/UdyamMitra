import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const projectId = 'demo-udyammitra-health-load';
assert.equal(process.env.GCLOUD_PROJECT, projectId);
assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
const hooks = registerHooks({
  resolve(name, context, resolve) {
    return resolve(name.startsWith('@/') ? new URL('../../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
  },
});
const { reconcile } = await import('../../lib/health/monitor.ts');
const { supplierKey } = await import('../../lib/purchases/purchaseIndex.ts');
const app = initializeApp({ projectId });
const db = getFirestore(app);
const business = db.collection('businesses').doc();
const ledger = business.collection('transactions');
const count = 10000;
const line = { itemId: 'service', quantity: 1, rate: 100, discount: 0, taxRate: 18, netAmount: 100, taxAmount: 18, totalAmount: 118 };
try {
  const setup = db.batch();
  setup.set(business, { ownerId: 'test' });
  for (const type of ['customer', 'vendor']) setup.set(business.collection('parties').doc(type), { type, openingBalance: 0 });
  for (const side of ['sales', 'purchase']) {
    const totals = business.collection('_' + side + 'Totals');
    const sale = side === 'sales';
    setup.set(totals.doc('progress'), { ready: true, version: 2 });
    setup.set(totals.doc('all-0'), sale ? { received: count * 1800, due: count * 10000 } : { tax: count * 1800, due: count * 11800 });
    setup.set(totals.doc('2026-12-0'), { [sale ? 'sales' : 'net']: 11800 * count });
  }
  setup.set(business.collection('_supplierDues').doc(supplierKey('vendor', 'Vendor')), { due: 11800 * count });
  await setup.commit();
  for (let offset = 0; offset < count; offset += 100) {
    const batch = db.batch();
    for (let i = offset; i < offset + 100; i++) {
      const base = { date: '2026-12-01', grandTotal: 118, taxAmountTotal: 18, subTotal: 100, discountTotal: 0, items: [line], stockPosting: {} };
      batch.create(ledger.doc('s' + i), { ...base, type: 'sale_invoice', number: 'S' + i, partyId: 'customer', status: 'partially_paid', amountPaid: 18 });
      batch.create(ledger.doc('b' + i), { ...base, type: 'purchase_invoice', number: 'B' + i, partyId: 'vendor', status: 'unpaid', amountPaid: 0 });
      batch.create(ledger.doc('payment' + i), { type: 'payment_in', number: 'P' + i, date: base.date, partyId: 'customer',
        status: 'paid', linkedInvoiceId: 's' + i, grandTotal: 18, amountPaid: 18 });
    }
    await batch.commit();
  }
  for (const changed of [false, true]) {
    if (changed) await ledger.doc('payment9999').update({ amountPaid: 19, grandTotal: 19 });
    const start = performance.now();
    const report = await reconcile(business);
    console.log({ records: report.transactions, findings: report.total, ms: Math.round(performance.now() - start) });
    assert.equal(report.transactions, count * 3);
    assert.equal(report.receivable, count * 10000 - (changed ? 100 : 0));
    assert.equal(report.payable, count * 11800);
    assert.equal(report.total, changed ? 1 : 0);
    if (changed) assert.equal(report.issues[0].reference, 'S9999');
  }
} finally {
  await deleteApp(app);
  hooks.deregister();
}
