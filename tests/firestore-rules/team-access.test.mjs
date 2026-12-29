import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { invoicePage } from '../../lib/sales/invoicePage.ts';
import fs from 'node:fs';
import { PROJECT_ID, seedFirestore } from '../fixtures/firestore.mjs';
import {
  PURCHASE_TRANSACTION_TYPES,
  SALES_TRANSACTION_TYPES,
  transactionTypesForScope,
} from '../../lib/transactions/access.ts';

let testEnv;

before(async () => {
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  if (!/^127\.0\.0\.1:\d+$/.test(emulatorHost ?? '')) {
    throw new Error('Start the local Firestore emulator with npm run test:rules.');
  }
  const port = Number(emulatorHost.split(':')[1]);
  const rules = fs.readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: '127.0.0.1',
      port
    }
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await seedFirestore(testEnv);
});

// Helper DB getters
const getOwnerDb = () => testEnv.authenticatedContext('owner_user', { email: 'owner@sample.test' }).firestore();
const getManagerDb = () => testEnv.authenticatedContext('manager_user', { email: 'manager@sample.test' }).firestore();
const getViewerDb = () => testEnv.authenticatedContext('viewer_user', { email: 'viewer@sample.test' }).firestore();
const getStorekeeperDb = () => testEnv.authenticatedContext('storekeeper_user', { email: 'store@sample.test' }).firestore();
const getRevokedDb = () => testEnv.authenticatedContext('revoked_user', { email: 'revoked@sample.test' }).firestore();
const getUnauthDb = () => testEnv.unauthenticatedContext().firestore();

test('Only the server can read or change financial health snapshots and schedules', async () => {
  for (const db of [getOwnerDb(), getManagerDb(), getUnauthDb()]) {
    for (const path of ['businesses/biz_main/_health/latest', '_financialHealthQueue/biz_main']) {
      await assertFails(db.doc(path).get());
      await assertFails(db.doc(path).set({ owner: 'owner_user', due: 0 }));
    }
  }
});

test('Backup frames and schedules are private and staged workspace IDs cannot be claimed', async () => {
  for (const db of [getOwnerDb(), getManagerDb(), getUnauthDb()]) {
    for (const path of ['_jobStatus/recovery', 'businesses/biz_main/_receiptObjects/sample',
      '_backupSchedules/biz_main', '_recoveryReservations/held', '_recoveryVault/owner_user/points/p', '_recoveryVault/owner_user/points/p/frames/0']) {
      await assertFails(db.doc(path).get());
      await assertFails(db.doc(path).set({ enabled: true }));
    }
  }
  await testEnv.withSecurityRulesDisabled(async ctx => ctx.firestore().doc('_recoveryReservations/held').set({ uid: 'owner_user' }));
  await assertFails(getOwnerDb().doc('businesses/held').set({ ownerId: 'owner_user' }));
  await assertSucceeds(getOwnerDb().doc('businesses/free').set({ ownerId: 'owner_user' }));
});

test('Financial history and closed periods cannot be bypassed from a client', async () => {
  const db = getOwnerDb();
  const policy = 'businesses/biz_main/_businessPolicies/period';
  const receipt = db.doc('businesses/biz_main/transactions/manual');
  for (const path of [policy, 'businesses/biz_main/_financialHistory/event', 'businesses/biz_main/_financialActions/action']) {
    await assertFails(db.doc(path).set({ through: null }));
    await assertFails(db.doc(path).get());
  }
  await assertSucceeds(receipt.set({ type: 'payment_in', grandTotal: 1 }));
  await testEnv.withSecurityRulesDisabled(async context => context.firestore().doc(policy).set({ through: '2026-01-01' }));
  await assertFails(receipt.update({ grandTotal: 10 }));
  await assertFails(receipt.delete());
  await assertFails(db.doc('businesses/biz_main/transactions/second').set({ type: 'payment_out' }));
});

test('Financial summaries and search terms are server-managed even for owners', async () => {
  for (const key of ['collection_followups/invoice', '_salesIndex/invoice', '_salesTotals/all-0', '_salesTotals/progress',
    '_purchaseIndex/bill', '_supplierDues/vendor', '_purchaseTotals/progress', '_purchaseTotals/all-0', '_documentNumbers/key']) {
    const ref = getOwnerDb().doc('businesses/biz_main/' + key);
    await assertFails(ref.get());
    await assertFails(ref.set({ ready: true, due: 0 }));
  }
});

test('Invoice pages preserve same-day rows and enforce sales access', async () => {
  const path = 'businesses/biz_main/transactions';
  const ids = Array.from({ length: 101 }, (_, i) => 'inv-' + String(i).padStart(3, '0'));
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const batch = db.batch();
    batch.delete(db.doc(path + '/sale_fixture'));
    for (const id of ids) batch.set(db.doc(path + '/' + id), { type: 'sale_invoice', date: '2099-01-01' });
    batch.set(db.doc(path + '/credit'), { type: 'sales_credit_note', returnOfId: ids[0], date: '2099-01-02' });
    await batch.commit();
  });
  const sales = testEnv.authenticatedContext('sales_user').firestore();
  const first = await invoicePage(sales, 'biz_main');
  const second = await invoicePage(sales, 'biz_main', first.next);
  const last = await invoicePage(sales, 'biz_main', second.next);
  assert.deepEqual([first, second, last].map(page => page.rows.length), [50, 50, 1]);
  assert.deepEqual([first, second, last].flatMap(page => page.rows.map(row => row.id)), ids.reverse());
  assert.equal(last.next, undefined);
  const notes = await sales.collection(path).where('type', '==', 'sales_credit_note').where('returnOfId', '==', 'inv-000').get();
  assert.equal(notes.size, 1);
  await assertFails(invoicePage(getStorekeeperDb(), 'biz_main'));
  await assertFails(invoicePage(getRevokedDb(), 'biz_main'));
  await assertFails(invoicePage(sales, 'biz_other'));
});

test('Synthetic business and clinic fixtures load with isolated access', async () => {
  const owner = getOwnerDb();
  const otherOwner = testEnv.authenticatedContext('other_owner').firestore();
  const clinicStaff = testEnv.authenticatedContext('clinic_staff').firestore();
  const salePath = 'businesses/biz_main/transactions/sale_fixture';
  const otherSalePath = 'businesses/biz_other/transactions/other_sale_fixture';
  const patientPath = 'businesses/biz_clinic/clinic_patients/patient_fixture';

  const sale = await assertSucceeds(owner.doc(salePath).get());
  assert.equal(sale.data()?.type, 'sale_invoice');
  const otherSale = await assertSucceeds(otherOwner.doc(otherSalePath).get());
  assert.equal(otherSale.data()?.number, 'OTHER-01');
  const patient = await assertSucceeds(clinicStaff.doc(patientPath).get());
  assert.equal(patient.data()?.name, 'Synthetic Patient');

  await assertFails(owner.doc(otherSalePath).get());
  await assertFails(otherOwner.doc(salePath).get());
  await assertFails(getViewerDb().doc(patientPath).get());
  await assertFails(getUnauthDb().doc(patientPath).get());
});

test('GST document preparations and reference claims are server-only', async () => {
  const paths = ['businesses/biz_main/gst_documents/einvoice-sale', 'businesses/biz_main/_gstDocumentKeys/sample'];
  await testEnv.withSecurityRulesDisabled(async context => {
    for (const path of paths) await context.firestore().doc(path).set({ status: 'recorded' });
  });
  for (const db of [getOwnerDb(), getManagerDb(), getUnauthDb()]) {
    for (const path of paths) {
      await assertFails(db.doc(path).get());
      await assertFails(db.doc(path).update({ status: 'prepared' }));
      await assertFails(db.doc(`${path}-forged`).set({ status: 'recorded' }));
    }
  }
});

test('accountant workbooks, schedules and restore receipts are server-only', async () => {
  const paths = ['businesses/biz_main/accountant_exports/2026-11', 'businesses/biz_main/_accountantSchedules/monthly', '_workspaceRestores/sample'];
  await testEnv.withSecurityRulesDisabled(async context => {
    for (const path of paths) await context.firestore().doc(path).set({ sensitive: true });
  });
  for (const db of [getOwnerDb(), getManagerDb(), getUnauthDb()]) {
    for (const path of paths) {
      await assertFails(db.doc(path).get());
      await assertFails(db.doc(path).delete());
      await assertFails(db.doc(`${path}-forged`).set({ sensitive: true }));
    }
  }
});

test('reminder delivery, settings and deduplication state are accessible only through the server', async () => {
  const paths = ['reminder_alerts/sample', 'reminder_runs/sample', '_reminderSchedules/in-app', '_reminderStock/item']
    .map(path => `businesses/biz_main/${path}`);
  await testEnv.withSecurityRulesDisabled(async context => {
    for (const path of paths) await context.firestore().doc(path).set({ status: 'completed' });
  });
  for (const db of [getOwnerDb(), getManagerDb(), getUnauthDb()]) {
    for (const path of paths) {
      await assertFails(db.doc(path).get());
      await assertFails(db.doc(path).delete());
      await assertFails(db.doc(`${path}-forged`).set({ status: 'completed' }));
    }
  }
});

test('approval requests, policy and business audit history cannot be read or changed directly', async () => {
  const paths = ['business_approvals/sample', 'business_audit/sample', '_businessPolicies/approvals']
    .map(path => `businesses/biz_main/${path}`);
  await testEnv.withSecurityRulesDisabled(async context => {
    for (const path of paths) await context.firestore().doc(path).set({ status: 'pending' });
  });
  for (const db of [getOwnerDb(), getManagerDb(), getUnauthDb()]) {
    for (const path of paths) {
      await assertFails(db.doc(path).get());
      await assertFails(db.doc(path).update({ status: 'approved' }));
      await assertFails(db.doc(path).delete());
      await assertFails(db.doc(`${path}-forged`).set({ status: 'approved' }));
    }
  }
});

test('recurring schedule templates are module-scoped and only the server advances them', async () => {
  const path = 'businesses/biz_main/recurring_schedules';
  const sales = testEnv.authenticatedContext('sales_user').firestore();
  const owner = getOwnerDb();
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await db.doc(`${path}/invoice`).set({ kind: 'sales', status: 'active', nextRunAt: 123 });
    await db.doc(`${path}/expense`).set({ kind: 'expenses', status: 'active', nextRunAt: 123 });
  });
  const scoped = await assertSucceeds(sales.collection(path).where('kind', '==', 'sales').get());
  assert.deepEqual(scoped.docs.map(doc => doc.id), ['invoice']);
  await assertSucceeds(owner.collection(path).where('kind', '==', 'expenses').get());
  await assertFails(sales.collection(path).get());
  await assertFails(sales.doc(`${path}/expense`).get());
  await assertFails(testEnv.authenticatedContext('other_owner').firestore().doc(`${path}/invoice`).get());
  await assertFails(getRevokedDb().doc(`${path}/invoice`).get());
  await assertFails(sales.doc(`${path}/forged`).set({ kind: 'sales', status: 'active' }));
  await assertFails(owner.doc(`${path}/invoice`).update({ nextRunAt: 0 }));
  await assertFails(owner.doc(`${path}/expense`).delete());
  await assertFails(sales.doc('businesses/biz_main/transactions/recurring-forged').set({ type: 'payment_in', recurringScheduleId: 'invoice' }));
});

test('The signed-in business lookup lists only businesses owned by the caller', async () => {
  const businesses = getOwnerDb().collection('businesses');
  const owned = await assertSucceeds(businesses.where('ownerId', '==', 'owner_user').get());
  assert.deepEqual(owned.docs.map((document) => document.id), ['biz_main']);

  await assertFails(businesses.get());
  await assertFails(businesses.where('ownerId', '==', 'other_owner').get());
  const staffDb = getViewerDb();
  const staffOwned = await assertSucceeds(staffDb.collection('businesses').where('ownerId', '==', 'viewer_user').get());
  assert.equal(staffOwned.empty, true);
  await assertSucceeds(staffDb.doc('businesses/biz_main').get());
});

test('Clinic directories require a clinic industry and the appropriate staff permission', async () => {
  await testEnv.withSecurityRulesDisabled(async context => {
    const admin = context.firestore();
    await admin.doc('businesses/biz_main/clinic_patients/legacy').set({ name: 'Synthetic legacy record' });
    await admin.doc('businesses/biz_clinic/members/clinic_viewer').set({
      uid: 'clinic_viewer', role: 'custom', status: 'active', permissions: { clinic: 'view' },
    });
    await admin.doc('businesses/biz_clinic/members/clinic_no_access').set({
      uid: 'clinic_no_access', role: 'custom', status: 'active', permissions: { clinic: 'none' },
    });
    await admin.doc('businesses/biz_clinic').update({ industry: ' Pharmacy ' });
  });

  const clinic = 'businesses/biz_clinic';
  const editor = testEnv.authenticatedContext('clinic_staff').firestore();
  const viewer = testEnv.authenticatedContext('clinic_viewer').firestore();
  const noAccess = testEnv.authenticatedContext('clinic_no_access').firestore();
  const records = ['clinic_patients/test', 'clinic_doctors/test', 'clinic_services/test', 'clinic_settings/general'];
  for (const record of records) {
    await assertSucceeds(editor.doc(`${clinic}/${record}`).set({ name: 'Synthetic record' }));
    await assertSucceeds(viewer.doc(`${clinic}/${record}`).get());
    await assertFails(viewer.doc(`${clinic}/${record}`).update({ name: 'Unauthorized edit' }));
    await assertFails(noAccess.doc(`${clinic}/${record}`).get());
    await assertFails(getManagerDb().doc(`businesses/biz_main/${record}`).set({ name: 'Wrong industry' }));
  }
  await assertFails(getOwnerDb().doc('businesses/biz_main/clinic_patients/legacy').get());
  await assertFails(getManagerDb().collection('businesses/biz_main/clinic_patients').get());
});

test('new clinic bills and their request receipts cannot be created directly by clinic editors', async () => {
  const bills = 'businesses/biz_clinic/clinic_bills';
  const requests = 'businesses/biz_clinic/_clinicBillRequests';
  await testEnv.withSecurityRulesDisabled(async context => {
    await context.firestore().doc(`${bills}/posted`).set({ paymentStatus: 'paid' });
  });
  for (const user of ['clinic_owner', 'clinic_staff']) {
    const scoped = testEnv.authenticatedContext(user).firestore();
    await assertSucceeds(scoped.doc(`${bills}/posted`).get());
    await assertFails(scoped.doc(`${bills}/unposted`).set({ paymentStatus: 'paid' }));
    await assertFails(scoped.doc(`${requests}/private`).get());
    await assertFails(scoped.doc(`${requests}/forged`).set({ signature: 'synthetic' }));
  }
});

test('clinic settlement records and patient financial totals are server-written', async () => {
  const root = 'businesses/biz_clinic';
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await db.doc(`${root}/clinic_bills/settlement-fixture`).set({ balanceDue: 5 });
    await db.doc(`${root}/clinic_payments/payment-fixture`).set({ amount: 5 });
  });
  const clinical = testEnv.authenticatedContext('clinic_staff').firestore();
  const patient = clinical.doc(`${root}/clinic_patients/patient_fixture`);
  await assertSucceeds(patient.update({ phone: '5550001' }));
  await assertFails(patient.update({ outstandingBalance: 99 }));
  await assertFails(clinical.doc(`${root}/clinic_patients/forged`).set({ name: 'Synthetic', totalSpent: 99 }));
  await assertFails(clinical.doc(`${root}/clinic_bills/settlement-fixture`).update({ balanceDue: 0 }));
  await assertSucceeds(clinical.doc(`${root}/clinic_payments/payment-fixture`).get());
  await assertFails(clinical.doc(`${root}/clinic_payments/payment-fixture`).delete());
  await assertFails(clinical.doc(`${root}/clinic_payments/forged`).set({ amount: 5 }));
  await assertFails(clinical.doc(`${root}/_clinicSettlementRequests/private`).get());
  await assertFails(clinical.doc(`${root}/_clinicSettlementRequests/forged`).set({ signature: 'synthetic' }));
  await assertSucceeds(clinical.doc(`${root}/clinic_audits/directory-entry`).set({ action: 'updated_doctor' }));
  await assertFails(clinical.doc(`${root}/clinic_audits/forged-actor`).set({ action: 'updated_doctor', actorUid: 'clinic_owner' }));
  await assertFails(clinical.doc(`${root}/clinic_audits/fake-refund`).set({ action: 'issued_refund' }));
  await assertFails(clinical.doc(`${root}/clinic_audits/settlement-reserved`).set({ action: 'updated_doctor' }));
});

test('clinic editors can maintain directories but cannot bypass the supplier, stock or expense transactions', async () => {
  const root = 'businesses/biz_clinic';
  const clinic = testEnv.authenticatedContext('clinic_staff').firestore();
  const stock = clinic.doc(`${root}/clinic_inventory/operation-stock`);
  const supplier = clinic.doc(`${root}/clinic_suppliers/operation-supplier`);
  await assertSucceeds(stock.set({ currentStock: 3, name: 'Synthetic stock' }));
  await assertSucceeds(supplier.set({ name: 'Synthetic supplier', outstandingBalance: 4, totalPurchases: 0 }));
  await assertSucceeds(stock.update({ name: 'Updated stock' }));
  await assertSucceeds(supplier.update({ name: 'Updated supplier' }));
  await assertFails(stock.update({ currentStock: 10 }));
  await assertFails(supplier.update({ outstandingBalance: 10 }));
  await assertFails(supplier.update({ totalPurchases: 10 }));
  for (const collection of ['clinic_purchases', 'clinic_stock_adjustments', 'clinic_expenses', '_clinicOperationRequests', '_clinicPurchaseNumbers']) {
    await assertFails(clinic.doc(`${root}/${collection}/forged`).set({ amount: 5 }));
  }
  for (const action of ['recorded_purchase', 'recorded_expense', 'adjusted_stock']) {
    await assertFails(clinic.doc(`${root}/clinic_audits/forged`).set({ action }));
  }
});

test('Expense viewers can read categories and expenses, while only editors can write categories', async () => {
  const root = 'businesses/biz_main';
  const viewer = testEnv.authenticatedContext('expense_viewer').firestore();
  const category = `${root}/expenseCategories/rent`;
  const expense = `${root}/expenses/posted`;
  const movement = `${root}/stock_adjustments/linked_expense`;
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await db.doc(`${root}/members/expense_viewer`).set({ status: 'active', permissions: { expenses: 'view' } });
    await db.doc(expense).set({ amount: 20, categoryId: 'rent' });
    await db.doc(movement).set({ expenseId: 'posted', type: 'reduce' });
  });
  await assertSucceeds(getOwnerDb().doc(category).set({ name: 'Rent' }));
  await assertSucceeds(viewer.doc(category).get());
  await assertSucceeds(viewer.doc(expense).get());
  await assertFails(viewer.doc(category).update({ name: 'Other' }));
  await assertFails(getOwnerDb().doc(`${root}/expenses/direct`).set({ amount: 20 }));
  await assertFails(getOwnerDb().doc(expense).update({ amount: 30 }));
  await assertFails(getOwnerDb().doc(expense).delete());
  await assertFails(getOwnerDb().doc(movement).update({ expenseId: null }));
  await assertFails(getOwnerDb().doc(movement).delete());
  await assertFails(getOwnerDb().doc(`${root}/stock_adjustments/forged_expense`).set({ expenseId: 'posted' }));
  await assertFails(getOwnerDb().doc(`${root}/stock_adjustments/expense-posted-restore`).set({ type: 'add' }));
  await assertFails(getOwnerDb().doc(`${root}/_expenseRequests/request`).set({ signature: 'forged' }));
});

test('Shared transaction queries enforce the signed-in module scope', async () => {
  const path = 'businesses/biz_main/transactions';
  const salesEditor = testEnv.authenticatedContext('sales_user').firestore();
  const purchaseViewer = testEnv.authenticatedContext('purchase_viewer').firestore();
  const unrelatedOwner = testEnv.authenticatedContext('other_owner').firestore();
  const noModuleAccess = testEnv.authenticatedContext('clinic_staff').firestore();

  const allowedQueries = [
    [getOwnerDb(), null, ['order_fixture', 'purchase_fixture', 'sale_fixture']],
    [getManagerDb(), 'both', ['order_fixture', 'purchase_fixture', 'sale_fixture']],
    [salesEditor, 'sales', ['sale_fixture']],
    [getViewerDb(), 'sales', ['sale_fixture']],
    [getStorekeeperDb(), 'purchases', ['order_fixture', 'purchase_fixture']],
    [purchaseViewer, 'purchases', ['order_fixture', 'purchase_fixture']],
  ];

  for (const [db, scope, expectedIds] of allowedQueries) {
    const ref = db.collection(path);
    const query = scope ? ref.where('type', 'in', transactionTypesForScope(scope)) : ref;
    const result = await assertSucceeds(query.get());
    assert.deepEqual(result.docs.map((document) => document.id).sort(), expectedIds);
  }

  await assertFails(salesEditor.collection(path).get());
  await assertFails(salesEditor.collection(path).where('type', 'in', transactionTypesForScope('both')).get());
  await assertFails(salesEditor.doc(`${path}/purchase_fixture`).get());
  await assertFails(getStorekeeperDb().doc(`${path}/sale_fixture`).get());

  for (const db of [getRevokedDb(), getUnauthDb(), unrelatedOwner, noModuleAccess]) {
    await assertFails(db.collection(path).where('type', 'in', transactionTypesForScope('sales')).get());
  }
});

test('Shared transaction writes follow the record type and edit permission', async () => {
  const path = 'businesses/biz_main/transactions';
  const salesEditor = testEnv.authenticatedContext('sales_user').firestore();
  const purchaseEditor = getStorekeeperDb();
  const salesViewer = getViewerDb();
  const purchaseViewer = testEnv.authenticatedContext('purchase_viewer').firestore();

  for (const [types, editor, otherEditor, viewer] of [
    [SALES_TRANSACTION_TYPES, salesEditor, purchaseEditor, salesViewer],
    [PURCHASE_TRANSACTION_TYPES, purchaseEditor, salesEditor, purchaseViewer],
  ]) {
    for (const type of types) {
      const docPath = `${path}/test_${type}`;
      const data = { type, number: type, grandTotal: 100,
        ...(type === 'purchase_invoice' ? { status: 'draft', amountPaid: 0 } : {}) };
      await assertFails(viewer.doc(docPath).set(data));
      await assertFails(otherEditor.doc(docPath).set(data));
      if (['sale_invoice', 'sales_credit_note', 'purchase_debit_note'].includes(type)) {
        await assertFails(editor.doc(docPath).set(data));
        continue;
      }
      await assertSucceeds(editor.doc(docPath).set(data));
      await assertSucceeds(viewer.doc(docPath).get());
      await assertFails(otherEditor.doc(docPath).update({ grandTotal: 200 }));
      await assertFails(otherEditor.doc(docPath).delete());
      await assertFails(viewer.doc(docPath).update({ grandTotal: 200 }));
      await assertFails(viewer.doc(docPath).delete());
      await assertSucceeds(editor.doc(docPath).update({ grandTotal: 200, type }));
      await assertSucceeds(editor.doc(docPath).delete());
    }
  }
});

test('Purchase clients can save drafts but cannot post bills, write receipts or change server records', async () => {
  const base = 'businesses/biz_main';
  const draft = getStorekeeperDb().doc(`${base}/transactions/new_purchase_draft`);
  const posted = `${base}/transactions/posted_purchase`;
  const receipt = `${base}/transactions/purchase_receipt`;
  const data = { type: 'purchase_invoice', status: 'draft', grandTotal: 200, amountPaid: 0 };
  await assertFails(draft.set({ ...data, status: 'unpaid' }));
  await assertFails(draft.set({ ...data, amountPaid: 10 }));
  await assertFails(draft.set({ ...data, purchaseRevision: 1 }));
  await assertSucceeds(draft.set(data));
  await assertFails(draft.update({ status: 'unpaid' }));
  await assertFails(draft.update({ stockPosting: { rice: 1 } }));
  await assertFails(getStorekeeperDb().doc(receipt).set({ type: 'payment_out', linkedInvoiceId: 'posted_purchase' }));
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().doc(posted).set({ ...data, status: 'partially_paid', amountPaid: 10, purchaseRevision: 1 });
    await context.firestore().doc(receipt).set({ type: 'payment_out', linkedInvoiceId: 'posted_purchase', grandTotal: 10 });
  });
  const owner = getOwnerDb();
  await assertSucceeds(owner.doc(posted).get());
  await assertFails(owner.doc(posted).update({ amountPaid: 80 }));
  await assertFails(owner.doc(posted).delete());
  await assertFails(owner.doc(receipt).update({ linkedInvoiceId: null }));
  await assertFails(owner.doc(receipt).delete());
  await assertFails(owner.doc(`${base}/_purchaseRequests/request`).set({ billId: 'posted_purchase' }));
});

test('Purchase order clients cannot set conversion state or bill links directly', async () => {
  const path = 'businesses/biz_main/transactions';
  const buyer = getStorekeeperDb();
  const order = buyer.doc(`${path}/order_conversion`);
  const draft = buyer.doc(`${path}/draft_conversion`);
  const pending = { type: 'purchase_order', status: 'sent' };
  const draftData = { type: 'purchase_invoice', status: 'draft', amountPaid: 0 };
  await assertFails(order.set({ ...pending, status: 'fully_billed' }));
  await assertFails(order.set({ ...pending, linkedPurchaseBillId: 'draft_conversion' }));
  await assertFails(order.set({ ...pending, orderReceivedUnits: [1] }));
  await assertSucceeds(order.set(pending));
  await assertFails(order.update({ orderReceivedUnits: [1], purchaseRevision: 1 }));
  await assertFails(order.update({ purchaseRevision: 1 }));
  await assertFails(order.update({ status: 'partially_billed' }));
  await assertFails(order.update({ status: 'fully_billed', linkedPurchaseBillId: 'draft_conversion' }));
  await assertFails(draft.set({ ...draftData, linkedPurchaseBillId: 'order_conversion' }));
  await assertSucceeds(draft.set(draftData));
  await assertFails(draft.update({ linkedPurchaseBillId: 'order_conversion' }));
  await testEnv.withSecurityRulesDisabled(context => context.firestore().doc(`${path}/order_conversion`).update({
    status: 'fully_billed', linkedPurchaseBillId: 'posted_bill',
  }));
  const ownerOrder = getOwnerDb().doc(`${path}/order_conversion`);
  await assertSucceeds(ownerOrder.get());
  await assertFails(ownerOrder.update({ status: 'sent', linkedPurchaseBillId: null }));
  await assertFails(ownerOrder.delete());
});

test('Shared transaction types are required at creation and stay fixed on update', async () => {
  const owner = getOwnerDb();
  const salesEditor = testEnv.authenticatedContext('sales_user').firestore();
  const path = 'businesses/biz_main/transactions';

  await assertFails(salesEditor.doc(`${path}/missing_type`).set({ number: 'MISSING' }));
  await assertFails(owner.doc(`${path}/unsupported_type`).set({ type: 'unsupported' }));
  await assertFails(salesEditor.doc(`${path}/sale_fixture`).update({ type: 'payment_in' }));
  await assertFails(owner.doc(`${path}/sale_fixture`).delete());
  await assertFails(owner.doc(`${path}/sale_fixture`).update({ type: 'purchase_invoice' }));
  await assertFails(getRevokedDb().doc(`${path}/sale_fixture`).update({ grandTotal: 200 }));
  await assertFails(owner.doc(`${path}/sale_fixture`).update({ grandTotal: 6000 }));
});

test('Client writes cannot change posted invoice balances or create, change and delete linked receipts', async () => {
  const path = 'businesses/biz_main/transactions/posted_invoice';
  await testEnv.withSecurityRulesDisabled((context) => context.firestore().doc(path).set({
    type: 'sale_invoice', status: 'unpaid', grandTotal: 100, amountPaid: 0, stockPosting: {},
  }));
  const sales = testEnv.authenticatedContext('sales_user').firestore();
  const related = 'businesses/biz_main/transactions/linked_receipt';
  await assertFails(sales.doc(path).update({ stockPosting: { item: [] } }));
  await assertFails(sales.doc(path).update({ status: 'cancelled' }));
  await assertFails(getOwnerDb().doc(path).delete());
  await assertFails(sales.doc(path).update({ amountPaid: 50, status: 'partially_paid', lastModifiedAt: '2026-12-01' }));
  await assertFails(getOwnerDb().doc(path).update({ amountPaid: 50 }));
  await assertFails(sales.doc(related).set({ type: 'payment_in', linkedInvoiceId: 'posted_invoice' }));
  await testEnv.withSecurityRulesDisabled((context) => context.firestore().doc(related).set({
    type: 'payment_in', linkedInvoiceId: 'posted_invoice', grandTotal: 50,
  }));
  await assertSucceeds(sales.doc(related).get());
  await assertFails(sales.doc(related).update({ linkedInvoiceId: null }));
  await assertFails(getOwnerDb().doc(related).delete());
  const standalone = sales.doc('businesses/biz_main/transactions/manual_receipt');
  await assertSucceeds(standalone.set({ type: 'payment_in', grandTotal: 25 }));
  await assertFails(standalone.update({ linkedInvoiceId: 'posted_invoice' }));
  await assertSucceeds(standalone.update({ grandTotal: 30 }));
  await assertFails(sales.doc('businesses/biz_main/_saleRequests/receipt').get());
});

test('Quotation state and invoice linkage are server-owned while legacy estimates remain readable', async () => {
  const base = 'businesses/biz_main/transactions';
  const sales = testEnv.authenticatedContext('sales_user').firestore();
  const managed = `${base}/managed_quote`;
  const legacy = `${base}/legacy_estimate`;
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().doc(managed).set({ type: 'estimate', status: 'draft', quotationStatus: 'accepted' });
    await context.firestore().doc(legacy).set({ type: 'estimate', status: 'draft' });
  });
  await assertSucceeds(sales.doc(managed).get());
  await assertFails(getRevokedDb().doc(managed).get());
  await assertFails(sales.doc(`${base}/forged_quote`).set({ type: 'estimate', quotationStatus: 'draft' }));
  await assertFails(sales.doc(legacy).update({ quotationStatus: 'accepted' }));
  await assertFails(sales.doc(managed).update({ quotationStatus: 'converted', convertedInvoiceId: 'fake' }));
  await assertFails(getOwnerDb().doc(managed).delete());
  await assertSucceeds(sales.doc(legacy).get());
  await assertSucceeds(sales.doc(legacy).update({ number: 'EST-OLD' }));
});

test('Return notes and their movements are server-owned and readable only for the matching module', async () => {
  const base = 'businesses/biz_main';
  const sales = testEnv.authenticatedContext('sales_user').firestore();
  const buyer = getStorekeeperDb();
  const credit = `${base}/transactions/posted_credit`;
  const debit = `${base}/transactions/posted_debit`;
  await testEnv.withSecurityRulesDisabled(async context => {
    await context.firestore().doc(credit).set({ type: 'sales_credit_note', returnOfId: 'sale_fixture' });
    await context.firestore().doc(debit).set({ type: 'purchase_debit_note', returnOfId: 'purchase_fixture' });
    await context.firestore().doc(`${base}/stock_adjustments/return-test`).set({ returnNoteId: 'posted_credit' });
  });
  await assertSucceeds(sales.doc(credit).get());
  await assertFails(sales.doc(debit).get());
  await assertSucceeds(buyer.doc(debit).get());
  await assertFails(buyer.doc(credit).get());
  await assertFails(getOwnerDb().doc(credit).delete());
  await assertFails(buyer.doc(debit).update({ grandTotal: 0 }));
  await assertFails(getOwnerDb().doc(`${base}/transactions/forged`).set({ type: 'purchase_invoice', status: 'draft', returnedTotal: 100 }));
  await assertFails(buyer.doc(`${base}/stock_adjustments/return-test`).update({ type: 'set' }));
  await assertFails(buyer.doc(`${base}/stock_adjustments/forged`).set({ returnNoteId: 'posted_credit' }));
  await assertFails(getOwnerDb().doc(`${base}/_returnRequests/forged`).set({ signature: 'forged' }));
});

test('An owner retains access to existing transactions without a known type', async () => {
  const path = 'businesses/biz_main/transactions/legacy_fixture';
  await testEnv.withSecurityRulesDisabled((context) =>
    context.firestore().doc(path).set({ number: 'LEGACY-01' }),
  );

  const ownerDoc = getOwnerDb().doc(path);
  const legacy = await assertSucceeds(ownerDoc.get());
  assert.equal(legacy.data()?.number, 'LEGACY-01');
  await assertFails(getManagerDb().doc(path).get());
  await assertSucceeds(ownerDoc.update({ number: 'LEGACY-02' }));
  await assertSucceeds(ownerDoc.delete());
});

test('=== Rule Test 1: Owner can create/update/delete a member doc; a non-owner member cannot ===', async (t) => {
  await t.test('Owner can create a member doc for a new employee', async () => {
    const db = getOwnerDb();
    await assertSucceeds(db.doc('businesses/biz_main/members/new_emp_1').set({
      uid: 'new_emp_1',
      email: 'newemp1@sample.test',
      displayName: 'New Employee 1',
      role: 'billing_executive',
      status: 'active',
      permissions: {
        sales: 'edit',
        purchases: 'none',
        inventory: 'view',
        parties: 'edit',
        banking: 'none',
        expenses: 'none',
        clinic: 'none',
        reports: 'none',
        settings: 'none',
        aiTools: 'none'
      },
      invitedBy: 'owner_user',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }));
  });

  await t.test('Non-owner manager CANNOT create a member doc', async () => {
    const db = getManagerDb();
    await assertFails(db.doc('businesses/biz_main/members/new_emp_2').set({
      uid: 'new_emp_2',
      email: 'newemp2@sample.test',
      displayName: 'New Employee 2',
      role: 'storekeeper',
      status: 'active',
      permissions: { sales: 'none', purchases: 'edit' },
      invitedBy: 'manager_user',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }));
  });

  await t.test('Owner can update an existing member role/permissions', async () => {
    const db = getOwnerDb();
    await assertSucceeds(db.doc('businesses/biz_main/members/viewer_user').update({
      role: 'accountant',
      'permissions.sales': 'edit'
    }));
  });

  await t.test('Non-owner manager CANNOT update a member role', async () => {
    const db = getManagerDb();
    await assertFails(db.doc('businesses/biz_main/members/viewer_user').update({
      role: 'manager'
    }));
  });

  await t.test('Owner can delete a non-owner member doc', async () => {
    const db = getOwnerDb();
    await assertSucceeds(db.doc('businesses/biz_main/members/viewer_user').delete());
  });

  await t.test('Non-owner manager CANNOT delete a member doc', async () => {
    const db = getManagerDb();
    await assertFails(db.doc('businesses/biz_main/members/storekeeper_user').delete());
  });
});

test('=== Rule Test 2: A member with sales: view can read but not write to sales ===', async (t) => {
  await t.test('Member with sales: view CAN read from sales', async () => {
    const db = getViewerDb();
    const doc = await assertSucceeds(db.doc('businesses/biz_main/sales/inv_101').get());
    assert.strictEqual(doc.exists, true);
    assert.strictEqual(doc.data().number, 'INV-101');
  });

  await t.test('Member with sales: view CANNOT write (create) to sales', async () => {
    const db = getViewerDb();
    await assertFails(db.doc('businesses/biz_main/sales/inv_102').set({
      number: 'INV-102',
      grandTotal: 1200,
      createdAt: new Date().toISOString()
    }));
  });

  await t.test('Member with sales: view CANNOT write (update) to sales', async () => {
    const db = getViewerDb();
    await assertFails(db.doc('businesses/biz_main/sales/inv_101').update({
      grandTotal: 6000
    }));
  });
});

test('=== Rule Test 3: A member with sales: none gets PERMISSION_DENIED on read and write ===', async (t) => {
  await t.test('Member with sales: none gets PERMISSION_DENIED on read', async () => {
    const db = getStorekeeperDb();
    await assertFails(db.doc('businesses/biz_main/sales/inv_101').get());
  });

  await t.test('Member with sales: none gets PERMISSION_DENIED on write', async () => {
    const db = getStorekeeperDb();
    await assertFails(db.doc('businesses/biz_main/sales/inv_103').set({
      number: 'INV-103',
      grandTotal: 900,
      createdAt: new Date().toISOString()
    }));
  });
});

test('=== Rule Test 4: A manager role cannot edit settings (cannot add/remove other members) ===', async (t) => {
  await t.test('Manager cannot add a new team member', async () => {
    const db = getManagerDb();
    await assertFails(db.doc('businesses/biz_main/members/staff_new').set({
      uid: 'staff_new',
      email: 'staff@sample.test',
      role: 'storekeeper',
      status: 'active'
    }));
  });

  await t.test('Manager cannot remove any team member', async () => {
    const db = getManagerDb();
    await assertFails(db.doc('businesses/biz_main/members/storekeeper_user').delete());
  });

  await t.test('Manager cannot create business invites', async () => {
    const db = getManagerDb();
    await assertFails(db.doc('businesses/biz_main/invites/inv_new').set({
      email: 'invitee@sample.test',
      role: 'accountant',
      status: 'pending',
      invitedBy: 'manager_user'
    }));
  });
});

test('=== Rule Test 5: An owner cannot be removed or demoted via their own members doc ===', async (t) => {
  await t.test('Owner CANNOT demote self by updating their own members doc', async () => {
    const db = getOwnerDb();
    await assertFails(db.doc('businesses/biz_main/members/owner_user').update({
      role: 'manager'
    }));
  });

  await t.test('Owner CANNOT delete their own members doc', async () => {
    const db = getOwnerDb();
    await assertFails(db.doc('businesses/biz_main/members/owner_user').delete());
  });

  await t.test('Manager CANNOT delete the owner members doc', async () => {
    const db = getManagerDb();
    await assertFails(db.doc('businesses/biz_main/members/owner_user').delete());
  });
});

test('=== Rule Test 6: Revoked (status: revoked) members lose all read/write access immediately ===', async (t) => {
  await t.test('Revoked member cannot read business document', async () => {
    const db = getRevokedDb();
    await assertFails(db.doc('businesses/biz_main').get());
  });

  await t.test('Revoked member cannot read sales invoices', async () => {
    const db = getRevokedDb();
    await assertFails(db.doc('businesses/biz_main/sales/inv_101').get());
  });

  await t.test('Revoked member cannot write sales invoices', async () => {
    const db = getRevokedDb();
    await assertFails(db.doc('businesses/biz_main/sales/inv_revoked').set({
      number: 'INV-REVOKED',
      grandTotal: 100
    }));
  });

  await t.test('Revoked member cannot read team members roster', async () => {
    const db = getRevokedDb();
    await assertFails(db.doc('businesses/biz_main/members/owner_user').get());
  });
});
