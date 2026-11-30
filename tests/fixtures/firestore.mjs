export const PROJECT_ID = 'demo-udyammitra-rbac-test';

const createdAt = '2026-01-15T09:00:00.000Z';
const generalBusiness = 'businesses/biz_main';
const otherBusiness = 'businesses/biz_other';
const clinic = 'businesses/biz_clinic';

const defaultPermissions = {
  sales: 'none',
  purchases: 'none',
  inventory: 'none',
  parties: 'none',
  banking: 'none',
  expenses: 'none',
  clinic: 'none',
  reports: 'none',
  settings: 'none',
  aiTools: 'none',
};

const managerPermissions = {
  sales: 'edit',
  purchases: 'edit',
  inventory: 'edit',
  parties: 'edit',
  banking: 'edit',
  expenses: 'edit',
  clinic: 'edit',
  reports: 'view',
  settings: 'view',
  aiTools: 'edit',
};

function member(uid, email, displayName, role, permissions, options = {}) {
  return {
    uid,
    email,
    displayName,
    role,
    permissions: { ...defaultPermissions, ...permissions },
    status: options.status ?? 'active',
    invitedBy: options.invitedBy ?? 'owner_user',
    createdAt,
    updatedAt: createdAt,
  };
}

function transaction(type, number, partyName, grandTotal) {
  return {
    type,
    number,
    date: createdAt,
    partyId: 'walk-in',
    partyName,
    items: [],
    subTotal: grandTotal,
    taxAmountTotal: 0,
    discountTotal: 0,
    grandTotal,
    amountPaid: 0,
    status: type === 'purchase_order' ? 'draft' : 'unpaid',
  };
}

export async function seedFirestore(testEnv) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const batch = db.batch();
    const records = {
      [generalBusiness]: { name: 'Sample Shop', ownerId: 'owner_user', industry: 'retail', createdAt },
      [otherBusiness]: { name: 'Sample Second Shop', ownerId: 'other_owner', industry: 'retail', createdAt },
      [clinic]: { name: 'Sample Clinic', ownerId: 'clinic_owner', industry: 'clinic', createdAt },
      [`${generalBusiness}/members/owner_user`]: member(
        'owner_user', 'owner@sample.test', 'Sample Owner', 'owner',
        { ...managerPermissions, settings: 'edit' }, { invitedBy: 'system' },
      ),
      [`${generalBusiness}/members/manager_user`]: member(
        'manager_user', 'manager@sample.test', 'Sample Manager', 'manager', managerPermissions,
      ),
      [`${generalBusiness}/members/viewer_user`]: member(
        'viewer_user', 'viewer@sample.test', 'Sample Viewer', 'custom', { sales: 'view' },
      ),
      [`${generalBusiness}/members/purchase_viewer`]: member(
        'purchase_viewer', 'purchase-viewer@sample.test', 'Sample Purchase Viewer', 'custom',
        { purchases: 'view' },
      ),
      [`${generalBusiness}/members/sales_user`]: member(
        'sales_user', 'sales@sample.test', 'Sample Billing Staff', 'billing_executive',
        { sales: 'edit', inventory: 'view', parties: 'edit' },
      ),
      [`${generalBusiness}/members/storekeeper_user`]: member(
        'storekeeper_user', 'store@sample.test', 'Sample Storekeeper', 'storekeeper',
        { purchases: 'edit', inventory: 'edit', parties: 'view' },
      ),
      [`${generalBusiness}/members/revoked_user`]: member(
        'revoked_user', 'revoked@sample.test', 'Sample Revoked Staff', 'manager',
        managerPermissions, { status: 'revoked' },
      ),
      [`${clinic}/members/clinic_staff`]: member(
        'clinic_staff', 'clinic-staff@sample.test', 'Sample Clinic Staff', 'custom',
        { clinic: 'edit' }, { invitedBy: 'clinic_owner' },
      ),
      [`${generalBusiness}/sales/inv_101`]: {
        number: 'INV-101',
        grandTotal: 5000,
        partyName: 'Sample Customer',
        createdAt,
      },
      [`${generalBusiness}/transactions/sale_fixture`]: transaction(
        'sale_invoice', 'SALE-01', 'Sample Customer', 5000,
      ),
      [`${generalBusiness}/transactions/purchase_fixture`]: transaction(
        'purchase_invoice', 'PURCHASE-01', 'Sample Supplier', 2500,
      ),
      [`${generalBusiness}/transactions/order_fixture`]: transaction(
        'purchase_order', 'ORDER-01', 'Sample Supplier', 1000,
      ),
      [`${otherBusiness}/transactions/other_sale_fixture`]: transaction(
        'sale_invoice', 'OTHER-01', 'Another Sample Customer', 600,
      ),
      [`${clinic}/clinic_patients/patient_fixture`]: {
        uhid: 'UHID-SAMPLE-01',
        name: 'Synthetic Patient',
        age: 30,
        gender: 'Other',
        bloodGroup: 'Unknown',
        phone: '',
        allergies: [],
        chronicConditions: [],
        createdAt,
        updatedAt: createdAt,
      },
    };

    for (const [path, data] of Object.entries(records)) {
      batch.set(db.doc(path), data);
    }
    await batch.commit();
  });
}
