import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const PROJECT_ID = 'demo-udyammitra-rbac-test';

let testEnv;

before(async () => {
  const rules = fs.readFileSync('firestore.rules', 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: '127.0.0.1',
      port: 8080
    }
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();

    // Seed test business tenant and members with security rules bypassed
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      
      // Business root
      await db.doc('businesses/biz_main').set({
        name: 'Bharat Enterprises',
        ownerId: 'owner_user',
        createdAt: new Date().toISOString()
      });

      // Owner member doc
      await db.doc('businesses/biz_main/members/owner_user').set({
        uid: 'owner_user',
        email: 'owner@bharat.com',
        displayName: 'Owner User',
        role: 'owner',
        permissions: {
          sales: 'edit',
          purchases: 'edit',
          inventory: 'edit',
          parties: 'edit',
          banking: 'edit',
          expenses: 'edit',
          clinic: 'edit',
          reports: 'view',
          settings: 'edit',
          aiTools: 'edit'
        },
        status: 'active',
        invitedBy: 'system',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });

      // Manager member doc
      await db.doc('businesses/biz_main/members/manager_user').set({
        uid: 'manager_user',
        email: 'manager@bharat.com',
        displayName: 'Manager User',
        role: 'manager',
        permissions: {
          sales: 'edit',
          purchases: 'edit',
          inventory: 'edit',
          parties: 'edit',
          banking: 'edit',
          expenses: 'edit',
          clinic: 'edit',
          reports: 'view',
          settings: 'view', // CANNOT edit settings
          aiTools: 'edit'
        },
        status: 'active',
        invitedBy: 'owner_user',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });

      // Sales-View-Only member doc (e.g. Auditor or Read-only sales clerk)
      await db.doc('businesses/biz_main/members/viewer_user').set({
        uid: 'viewer_user',
        email: 'viewer@bharat.com',
        displayName: 'Viewer User',
        role: 'custom',
        permissions: {
          sales: 'view',
          purchases: 'none',
          inventory: 'none',
          parties: 'none',
          banking: 'none',
          expenses: 'none',
          clinic: 'none',
          reports: 'none',
          settings: 'none',
          aiTools: 'none'
        },
        status: 'active',
        invitedBy: 'owner_user',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });

      // Sales-None member doc (e.g. Storekeeper with 0 sales access)
      await db.doc('businesses/biz_main/members/storekeeper_user').set({
        uid: 'storekeeper_user',
        email: 'store@bharat.com',
        displayName: 'Storekeeper User',
        role: 'storekeeper',
        permissions: {
          sales: 'none',
          purchases: 'edit',
          inventory: 'edit',
          parties: 'view',
          banking: 'none',
          expenses: 'none',
          clinic: 'none',
          reports: 'none',
          settings: 'none',
          aiTools: 'none'
        },
        status: 'active',
        invitedBy: 'owner_user',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });

      // Revoked member doc
      await db.doc('businesses/biz_main/members/revoked_user').set({
        uid: 'revoked_user',
        email: 'revoked@bharat.com',
        displayName: 'Revoked User',
        role: 'manager',
        permissions: {
          sales: 'edit',
          purchases: 'edit',
          inventory: 'edit',
          parties: 'edit',
          banking: 'edit',
          expenses: 'edit',
          clinic: 'edit',
          reports: 'view',
          settings: 'view',
          aiTools: 'edit'
        },
        status: 'revoked', // REVOKED STATUS
        invitedBy: 'owner_user',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });

      // Sample sales invoice
      await db.doc('businesses/biz_main/sales/inv_101').set({
        number: 'INV-101',
        grandTotal: 5000,
        partyName: 'Rahul Verma',
        createdAt: new Date().toISOString()
      });
    });
  }
});

// Helper DB getters
const getOwnerDb = () => testEnv.authenticatedContext('owner_user', { email: 'owner@bharat.com' }).firestore();
const getManagerDb = () => testEnv.authenticatedContext('manager_user', { email: 'manager@bharat.com' }).firestore();
const getViewerDb = () => testEnv.authenticatedContext('viewer_user', { email: 'viewer@bharat.com' }).firestore();
const getStorekeeperDb = () => testEnv.authenticatedContext('storekeeper_user', { email: 'store@bharat.com' }).firestore();
const getRevokedDb = () => testEnv.authenticatedContext('revoked_user', { email: 'revoked@bharat.com' }).firestore();
const getUnauthDb = () => testEnv.unauthenticatedContext().firestore();

test('=== Rule Test 1: Owner can create/update/delete a member doc; a non-owner member cannot ===', async (t) => {
  await t.test('Owner can create a member doc for a new employee', async () => {
    const db = getOwnerDb();
    await assertSucceeds(db.doc('businesses/biz_main/members/new_emp_1').set({
      uid: 'new_emp_1',
      email: 'newemp1@bharat.com',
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
      email: 'newemp2@bharat.com',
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
      email: 'staff@bharat.com',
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
      email: 'invitee@bharat.com',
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
