import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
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
      const data = { type, number: type, grandTotal: 100 };
      await assertFails(viewer.doc(docPath).set(data));
      await assertFails(otherEditor.doc(docPath).set(data));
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

test('Shared transaction types are required at creation and stay fixed on update', async () => {
  const owner = getOwnerDb();
  const salesEditor = testEnv.authenticatedContext('sales_user').firestore();
  const path = 'businesses/biz_main/transactions';

  await assertFails(salesEditor.doc(`${path}/missing_type`).set({ number: 'MISSING' }));
  await assertFails(owner.doc(`${path}/unsupported_type`).set({ type: 'unsupported' }));
  await assertFails(salesEditor.doc(`${path}/sale_fixture`).update({ type: 'payment_in' }));
  await assertFails(owner.doc(`${path}/sale_fixture`).update({ type: 'purchase_invoice' }));
  await assertFails(getRevokedDb().doc(`${path}/sale_fixture`).update({ grandTotal: 200 }));
  await assertSucceeds(owner.doc(`${path}/sale_fixture`).update({ grandTotal: 6000 }));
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
