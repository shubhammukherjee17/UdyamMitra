import { test } from 'node:test';
import assert from 'node:assert/strict';

/**
 * Mock Firestore Security Rules Evaluator
 * Replicates the exact predicate logic defined in firestore.rules
 */
class MockSecurityRulesEngine {
  constructor() {
    this.users = new Map();
    this.businesses = new Map();
    this.members = new Map(); // key: `${bizId}_${uid}`
    this.auditLogs = new Map();
    this.patients = new Map();
    this.transactions = new Map();
    this.reportSnapshots = new Map();
  }

  seedBusiness(businessId, ownerId) {
    this.businesses.set(businessId, { id: businessId, ownerId });
    this.members.set(`${businessId}_${ownerId}`, { 
      role: 'owner', 
      status: 'active',
      permissions: {
        sales: 'edit', purchases: 'edit', inventory: 'edit', parties: 'edit',
        banking: 'edit', expenses: 'edit', clinic: 'edit', reports: 'view',
        settings: 'edit', aiTools: 'edit'
      },
      joinedAt: new Date().toISOString() 
    });
  }

  seedMember(businessId, uid, role, permissions = {}, status = 'active') {
    this.members.set(`${businessId}_${uid}`, { 
      role, 
      status, 
      permissions, 
      joinedAt: new Date().toISOString() 
    });
  }

  // Helper implementations from firestore.rules
  isAuthenticated(auth) {
    return auth !== null && typeof auth.uid === 'string';
  }

  isBusinessOwner(businessId, auth) {
    if (!this.isAuthenticated(auth)) return false;
    const biz = this.businesses.get(businessId);
    return biz && biz.ownerId === auth.uid;
  }

  isBusinessMember(businessId, auth) {
    if (!this.isAuthenticated(auth)) return false;
    if (this.isBusinessOwner(businessId, auth)) return true;
    const m = this.members.get(`${businessId}_${auth.uid}`);
    return m ? (m.status === 'active') : false;
  }

  hasPermission(businessId, module, level, auth) {
    if (!this.isAuthenticated(auth)) return false;
    if (this.isBusinessOwner(businessId, auth)) return true;
    const m = this.members.get(`${businessId}_${auth.uid}`);
    if (!m || m.status !== 'active') return false;
    if (m.role === 'owner') return true;
    const perms = m.permissions || {};
    const modLevel = perms[module];
    if (!modLevel || modLevel === 'none') return false;
    if (level === 'view') {
      return modLevel === 'view' || modLevel === 'edit';
    }
    return modLevel === 'edit';
  }

  canCreateMember(businessId, targetUid, targetRole, auth) {
    if (!this.isBusinessOwner(businessId, auth)) return false;
    if (targetUid === auth.uid) return false;
    return true;
  }

  canUpdateMember(businessId, targetUid, newRole, auth) {
    if (!this.isBusinessOwner(businessId, auth)) return false;
    const biz = this.businesses.get(businessId);
    if (targetUid === biz?.ownerId) return false; // Owner cannot be demoted
    return true;
  }

  canDeleteMember(businessId, targetUid, auth) {
    if (!this.isBusinessOwner(businessId, auth)) return false;
    const biz = this.businesses.get(businessId);
    if (targetUid === biz?.ownerId) return false; // Owner cannot be removed
    return true;
  }

  getMemberRole(businessId, auth) {
    if (this.isBusinessOwner(businessId, auth)) return 'owner';
    const m = this.members.get(`${businessId}_${auth.uid}`);
    return m ? m.role : 'none';
  }

  isBusinessAdmin(businessId, auth) {
    if (!this.isAuthenticated(auth)) return false;
    if (this.isBusinessOwner(businessId, auth)) return true;
    const role = this.getMemberRole(businessId, auth);
    return role === 'owner' || role === 'admin';
  }

  // Evaluation operations
  canReadBusiness(businessId, auth) {
    return this.isBusinessMember(businessId, auth);
  }

  canUpdateBusiness(businessId, newOwnerId, auth) {
    if (!this.isBusinessAdmin(businessId, auth)) return false;
    const existing = this.businesses.get(businessId);
    // ownerId immutability check
    if (existing && newOwnerId !== existing.ownerId) return false;
    return true;
  }

  canDeleteBusiness(businessId, auth) {
    return this.isBusinessOwner(businessId, auth);
  }

  canReadTransactions(businessId, auth) {
    return this.isBusinessMember(businessId, auth);
  }

  canDeleteTransaction(businessId, auth) {
    return this.isBusinessAdmin(businessId, auth);
  }

  canReadPatientData(businessId, auth) {
    return this.isBusinessMember(businessId, auth);
  }

  canDeletePatientData(businessId, auth) {
    return this.isBusinessAdmin(businessId, auth);
  }

  canCreateAudit(businessId, auth) {
    return this.isBusinessMember(businessId, auth);
  }

  canUpdateAudit(businessId, auth) {
    // Audits are strictly immutable in rules (allow update: if false)
    return false;
  }

  canDeleteAudit(businessId, auth) {
    // Audits are strictly immutable in rules (allow delete: if false)
    return false;
  }

  canAssignRole(businessId, targetRole, auth) {
    if (!this.isBusinessAdmin(businessId, auth)) return false;
    if (targetRole === 'owner' && !this.isBusinessOwner(businessId, auth)) {
      return false; // Staff/Admin cannot escalate someone to Owner
    }
    return ['owner', 'admin', 'staff'].includes(targetRole);
  }
}

test('--- Security Suite 1: Authentication & Basic Access ---', async (t) => {
  const engine = new MockSecurityRulesEngine();
  engine.seedBusiness('biz_alpha', 'user_owner_a');

  await t.test('Unauthenticated user cannot read business', () => {
    assert.strictEqual(engine.canReadBusiness('biz_alpha', null), false);
  });

  await t.test('Unauthenticated user cannot read financial transactions', () => {
    assert.strictEqual(engine.canReadTransactions('biz_alpha', null), false);
  });

  await t.test('Authenticated member can read business', () => {
    assert.strictEqual(engine.canReadBusiness('biz_alpha', { uid: 'user_owner_a' }), true);
  });
});

test('--- Security Suite 2: Multi-Tenant Business Isolation ---', async (t) => {
  const engine = new MockSecurityRulesEngine();
  engine.seedBusiness('biz_alpha', 'user_a');
  engine.seedBusiness('biz_beta', 'user_b');
  engine.seedMember('biz_alpha', 'staff_a', 'staff');

  await t.test('User A cannot access Business B data', () => {
    assert.strictEqual(engine.canReadBusiness('biz_beta', { uid: 'user_a' }), false);
    assert.strictEqual(engine.canReadTransactions('biz_beta', { uid: 'user_a' }), false);
  });

  await t.test('User B cannot access Business A data', () => {
    assert.strictEqual(engine.canReadBusiness('biz_alpha', { uid: 'user_b' }), false);
    assert.strictEqual(engine.canReadTransactions('biz_alpha', { uid: 'user_b' }), false);
  });

  await t.test('Staff in Business A cannot read Business B data', () => {
    assert.strictEqual(engine.canReadBusiness('biz_beta', { uid: 'staff_a' }), false);
  });
});

test('--- Security Suite 3: Role Escalation & RBAC Boundary ---', async (t) => {
  const engine = new MockSecurityRulesEngine();
  engine.seedBusiness('biz_alpha', 'owner_a');
  engine.seedMember('biz_alpha', 'admin_a', 'admin');
  engine.seedMember('biz_alpha', 'staff_a', 'staff');

  await t.test('Staff cannot delete financial transactions', () => {
    assert.strictEqual(engine.canDeleteTransaction('biz_alpha', { uid: 'staff_a' }), false);
  });

  await t.test('Admin can delete financial transactions', () => {
    assert.strictEqual(engine.canDeleteTransaction('biz_alpha', { uid: 'admin_a' }), true);
  });

  await t.test('Admin cannot escalate a member to Owner', () => {
    assert.strictEqual(engine.canAssignRole('biz_alpha', 'owner', { uid: 'admin_a' }), false);
  });

  await t.test('Staff cannot assign any roles', () => {
    assert.strictEqual(engine.canAssignRole('biz_alpha', 'admin', { uid: 'staff_a' }), false);
    assert.strictEqual(engine.canAssignRole('biz_alpha', 'staff', { uid: 'staff_a' }), false);
  });

  await t.test('Owner can assign admin or owner roles', () => {
    assert.strictEqual(engine.canAssignRole('biz_alpha', 'admin', { uid: 'owner_a' }), true);
    assert.strictEqual(engine.canAssignRole('biz_alpha', 'owner', { uid: 'owner_a' }), true);
  });
});

test('--- Security Suite 4: Ownership Protection & Immutability ---', async (t) => {
  const engine = new MockSecurityRulesEngine();
  engine.seedBusiness('biz_alpha', 'owner_a');
  engine.seedMember('biz_alpha', 'admin_a', 'admin');

  await t.test('Admin cannot hijack business ownership by changing ownerId', () => {
    assert.strictEqual(engine.canUpdateBusiness('biz_alpha', 'admin_a', { uid: 'admin_a' }), false);
  });

  await t.test('Owner retains immutable ownerId', () => {
    assert.strictEqual(engine.canUpdateBusiness('biz_alpha', 'owner_a', { uid: 'owner_a' }), true);
  });

  await t.test('Admin cannot delete business vault', () => {
    assert.strictEqual(engine.canDeleteBusiness('biz_alpha', { uid: 'admin_a' }), false);
  });

  await t.test('Owner can delete business vault', () => {
    assert.strictEqual(engine.canDeleteBusiness('biz_alpha', { uid: 'owner_a' }), true);
  });
});

test('--- Security Suite 5: Clinic Patient PHI Protection ---', async (t) => {
  const engine = new MockSecurityRulesEngine();
  engine.seedBusiness('clinic_delhi', 'dr_sharma');
  engine.seedBusiness('clinic_mumbai', 'dr_patel');
  engine.seedMember('clinic_delhi', 'nurse_delhi', 'staff');

  await t.test('Delhi clinic staff can view Delhi patient records', () => {
    assert.strictEqual(engine.canReadPatientData('clinic_delhi', { uid: 'nurse_delhi' }), true);
  });

  await t.test('Delhi clinic staff CANNOT view Mumbai patient records', () => {
    assert.strictEqual(engine.canReadPatientData('clinic_mumbai', { uid: 'nurse_delhi' }), false);
  });

  await t.test('Staff cannot delete patient master records', () => {
    assert.strictEqual(engine.canDeletePatientData('clinic_delhi', { uid: 'nurse_delhi' }), false);
  });

  await t.test('Doctor/Owner can manage and delete patient records', () => {
    assert.strictEqual(engine.canDeletePatientData('clinic_delhi', { uid: 'dr_sharma' }), true);
  });
});

test('--- Security Suite 6: Immutable Audit Logs ---', async (t) => {
  const engine = new MockSecurityRulesEngine();
  engine.seedBusiness('biz_alpha', 'owner_a');
  engine.seedMember('biz_alpha', 'staff_a', 'staff');

  await t.test('Member can append audit log', () => {
    assert.strictEqual(engine.canCreateAudit('biz_alpha', { uid: 'staff_a' }), true);
  });

  await t.test('Staff CANNOT update audit log', () => {
    assert.strictEqual(engine.canUpdateAudit('biz_alpha', { uid: 'staff_a' }), false);
  });

  await t.test('Owner CANNOT update audit log (strictly append-only)', () => {
    assert.strictEqual(engine.canUpdateAudit('biz_alpha', { uid: 'owner_a' }), false);
  });

  await t.test('Owner CANNOT delete audit log (tamper-proof record)', () => {
    assert.strictEqual(engine.canDeleteAudit('biz_alpha', { uid: 'owner_a' }), false);
  });
});

test('--- Security Suite 7: Team Access & RBAC Permissions Matrix ---', async (t) => {
  const engine = new MockSecurityRulesEngine();
  engine.seedBusiness('biz_rbac', 'owner_x');
  engine.seedMember('biz_rbac', 'manager_x', 'manager', {
    sales: 'edit', purchases: 'edit', inventory: 'edit', parties: 'edit',
    banking: 'edit', expenses: 'edit', clinic: 'edit', reports: 'view',
    settings: 'view', aiTools: 'edit'
  });
  engine.seedMember('biz_rbac', 'billing_x', 'billing_executive', {
    sales: 'edit', purchases: 'none', inventory: 'view', parties: 'edit',
    banking: 'none', expenses: 'none', clinic: 'none', reports: 'none',
    settings: 'none', aiTools: 'none'
  });
  engine.seedMember('biz_rbac', 'viewer_x', 'custom', {
    sales: 'view', purchases: 'none', inventory: 'none', parties: 'none',
    banking: 'none', expenses: 'none', clinic: 'none', reports: 'none',
    settings: 'none', aiTools: 'none'
  });
  engine.seedMember('biz_rbac', 'store_x', 'storekeeper', {
    sales: 'none', purchases: 'edit', inventory: 'edit', parties: 'view',
    banking: 'none', expenses: 'none', clinic: 'none', reports: 'none',
    settings: 'none', aiTools: 'none'
  });
  engine.seedMember('biz_rbac', 'revoked_x', 'manager', {
    sales: 'edit', purchases: 'edit'
  }, 'revoked');

  await t.test('Owner can create, update, and delete members', () => {
    assert.strictEqual(engine.canCreateMember('biz_rbac', 'new_emp', 'billing_executive', { uid: 'owner_x' }), true);
    assert.strictEqual(engine.canUpdateMember('biz_rbac', 'billing_x', 'accountant', { uid: 'owner_x' }), true);
    assert.strictEqual(engine.canDeleteMember('biz_rbac', 'billing_x', { uid: 'owner_x' }), true);
  });

  await t.test('Non-owner manager CANNOT create, update, or delete members', () => {
    assert.strictEqual(engine.canCreateMember('biz_rbac', 'new_emp', 'billing_executive', { uid: 'manager_x' }), false);
    assert.strictEqual(engine.canUpdateMember('biz_rbac', 'billing_x', 'accountant', { uid: 'manager_x' }), false);
    assert.strictEqual(engine.canDeleteMember('biz_rbac', 'billing_x', { uid: 'manager_x' }), false);
  });

  await t.test('Member with sales: view can read but not write to sales', () => {
    assert.strictEqual(engine.hasPermission('biz_rbac', 'sales', 'view', { uid: 'viewer_x' }), true);
    assert.strictEqual(engine.hasPermission('biz_rbac', 'sales', 'edit', { uid: 'viewer_x' }), false);
  });

  await t.test('Member with sales: none gets PERMISSION_DENIED on read and write', () => {
    assert.strictEqual(engine.hasPermission('biz_rbac', 'sales', 'view', { uid: 'store_x' }), false);
    assert.strictEqual(engine.hasPermission('biz_rbac', 'sales', 'edit', { uid: 'store_x' }), false);
  });

  await t.test('Manager cannot edit settings', () => {
    assert.strictEqual(engine.hasPermission('biz_rbac', 'settings', 'edit', { uid: 'manager_x' }), false);
    assert.strictEqual(engine.hasPermission('biz_rbac', 'settings', 'view', { uid: 'manager_x' }), true);
  });

  await t.test('Owner cannot be removed or demoted via their own members doc', () => {
    assert.strictEqual(engine.canUpdateMember('biz_rbac', 'owner_x', 'manager', { uid: 'owner_x' }), false);
    assert.strictEqual(engine.canDeleteMember('biz_rbac', 'owner_x', { uid: 'owner_x' }), false);
    assert.strictEqual(engine.canDeleteMember('biz_rbac', 'owner_x', { uid: 'manager_x' }), false);
  });

  await t.test('Revoked member loses all access immediately', () => {
    assert.strictEqual(engine.isBusinessMember('biz_rbac', { uid: 'revoked_x' }), false);
    assert.strictEqual(engine.hasPermission('biz_rbac', 'sales', 'view', { uid: 'revoked_x' }), false);
    assert.strictEqual(engine.hasPermission('biz_rbac', 'sales', 'edit', { uid: 'revoked_x' }), false);
    assert.strictEqual(engine.hasPermission('biz_rbac', 'purchases', 'edit', { uid: 'revoked_x' }), false);
  });
});

