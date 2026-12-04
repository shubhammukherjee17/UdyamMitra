import { readFile } from 'node:fs/promises';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { expect, test } from '@playwright/test';
import Papa from 'papaparse';

const projectId = 'demo-udyammitra-release';
const clinic = 'release-clinic';
const retail = 'release-shop';
const financeClinic = 'release-finance';
const financeDoctor = 'Dr Finance, Test';
const financePatient = 'Synthetic Finance, Patient';
const financeDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', dateStyle: 'short' }).format(new Date());
const password = 'Clinic-release-test-2026!';
const patient = 'Synthetic Release Patient';
const doctor = 'Dr Synthetic Release';
const service = 'Synthetic Release Consultation';
const updatedClinic = 'Release Clinic Updated';
const legacy = 'Synthetic Legacy Doctor';
const billingPatient = 'Synthetic Billing Patient';
const pharmacyItem = 'Synthetic Pharmacy Item';
const pharmacyId = 'release-pharmacy-item';
const operationsItem = 'Synthetic Operations Stock';
const operationsItemId = 'release-operations-stock';
const operationsSupplier = 'Synthetic Operations Supplier';
const operationsSupplierId = 'release-operations-supplier';
const settlementPatient = 'Synthetic Settlement Patient';
const settlementBill = 'RELEASE-SETTLEMENT';
const cancellationBill = 'RELEASE-CANCELLATION';
const users = {
  editor: { business: clinic, level: 'edit' },
  viewer: { business: clinic, level: 'view' },
  restricted: { business: clinic, level: 'none' },
  shop: { business: retail, level: 'edit' },
  finance: { business: financeClinic, level: 'edit' },
};

let app;
test.beforeAll(async () => {
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099'
    || process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080') {
    throw new Error('Clinic fixtures require local Firebase emulators.');
  }
  app = initializeApp({ projectId }, 'clinic-release-fixtures');
  const db = getFirestore(app);
  const auth = getAuth(app);
  const batch = db.batch();
  batch.set(db.doc(`businesses/${clinic}`), { ownerId: 'demo-clinic-owner', name: 'Release Clinic', industry: 'pharmacy' });
  batch.set(db.doc(`businesses/${retail}`), { ownerId: 'demo-shop-owner', name: 'Release Shop', industry: 'retail' });
  batch.set(db.doc(`businesses/${financeClinic}`), { ownerId: 'demo-finance-owner', name: 'Finance Test Clinic', industry: 'pharmacy' });
  batch.set(db.doc(`businesses/${financeClinic}/clinic_doctors/finance-doctor`), {
    name: financeDoctor, specialization: 'General Medicine', consultationFee: 200, commissionPercentage: 25, isActive: true,
  });
  batch.set(db.doc(`businesses/${financeClinic}/clinic_purchases/finance-purchase`), {
    invoiceDate: financeDate, amountPaid: 30,
    items: [{ taxRate: 5, taxAmount: 2.5, totalAmount: 52.5 }],
  });
  batch.set(db.doc(`businesses/${financeClinic}/clinic_expenses/finance-expense`), { date: financeDate, amount: 10 });
  for (const [id, name, expiryDate] of [
    ['expired', 'Finance Expired Sample', '2000-01-01'],
    ['expiring', 'Finance Near Expiry Sample', financeDate],
    ['safe', 'Finance Future Expiry Sample', '2099-01-01'],
  ]) {
    batch.set(db.doc(`businesses/${financeClinic}/clinic_inventory/${id}`), {
      name, expiryDate, unit: 'Pcs', currentStock: 3, purchasePrice: 12, sellingPrice: 20, batchNumber: id, reorderLevel: 1,
    });
  }
  batch.set(db.doc(`businesses/${clinic}/clinic_settings/general`), { clinicName: 'Release Clinic', billPrefix: 'CLN' });
  batch.set(db.doc(`businesses/${clinic}/clinic_doctors/legacy-firestore-key`), {
    id: 'doc-old-id', name: legacy, specialization: 'General Medicine', registrationNumber: '',
    consultationFee: 300, commissionPercent: 0, isActive: true,
  });
  batch.set(db.doc(`businesses/${clinic}/clinic_patients/release-patient`), {
    name: billingPatient, phone: '9876543222', uhid: 'SYNTHETIC-BILLING', age: 30, gender: 'Other',
    bloodGroup: 'Unknown', allergies: [], chronicConditions: [], createdAt: '2026-01-01T00:00:00.000Z',
  });
  batch.set(db.doc(`businesses/${clinic}/clinic_inventory/${pharmacyId}`), {
    name: pharmacyItem, currentStock: 9, purchasePrice: 12, sellingPrice: 20, unit: 'Pcs',
    category: 'Tablets', batchNumber: 'SYNTHETIC-BATCH', expiryDate: '2099-01-01', reorderLevel: 1, taxRate: 5,
  });
  batch.set(db.doc(`businesses/${clinic}/clinic_inventory/${operationsItemId}`), {
    name: operationsItem, currentStock: 4, purchasePrice: 12, sellingPrice: 20, unit: 'Pcs',
    category: 'Tablets', batchNumber: 'OPERATIONS-BATCH', expiryDate: '2099-01-01', reorderLevel: 1, taxRate: 5,
  });
  batch.set(db.doc(`businesses/${clinic}/clinic_suppliers/${operationsSupplierId}`), {
    name: operationsSupplier, phone: '5550000', email: '', address: '', outstandingBalance: 4, totalPurchases: 0,
  });
  const oldDate = new Date(Date.now() - 40 * 86_400_000).toISOString();
  batch.set(db.doc(`businesses/${clinic}/clinic_patients/settlement-patient`), {
    name: settlementPatient, phone: '9876543223', uhid: 'SYNTHETIC-SETTLEMENT', age: 30, gender: 'Other',
    bloodGroup: 'Unknown', allergies: [], chronicConditions: [], createdAt: oldDate,
    totalSpent: 125, outstandingBalance: 125,
  });
  for (const [key, number, total] of [['settle', settlementBill, 100], ['cancel', cancellationBill, 25]]) {
    batch.set(db.doc(`businesses/${clinic}/clinic_bills/${key}`), {
      billNumber: number, patientId: 'settlement-patient', patientName: settlementPatient, patientPhone: '9876543223',
      date: oldDate, items: [], subtotal: total, grandTotal: total, amountPaid: 0, balanceDue: total, paymentStatus: 'pending',
      discountTotal: 0, taxTotal: 0, cgstTotal: 0, sgstTotal: 0, igstTotal: 0, paymentMethod: 'Cash', createdAt: oldDate,
      settlementVersion: 1,
    });
  }
  for (const [key, { business, level }] of Object.entries(users)) {
    const uid = `clinic-release-${key}`;
    const email = `${uid}@example.test`;
    await auth.createUser({ uid, email, password, emailVerified: true });
    batch.set(db.doc(`users/${uid}`), { uid, email, name: uid, currentBusinessId: business, onboardingCompleted: true });
    batch.set(db.doc(`businesses/${business}/members/${uid}`), {
      uid, email, displayName: uid, role: 'custom', status: 'active', permissions: { clinic: level },
    });
  }
  await batch.commit();
});

test.afterAll(async () => {
  if (app) await deleteApp(app);
});

async function signIn(page, user) {
  await page.goto('/login');
  await page.locator('#email').fill(`clinic-release-${user}@example.test`);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: /^Sign In/ }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('clinic staff can persist directory records while access and editing stay scoped', async ({ page, browser, baseURL }) => {
  await signIn(page, 'editor');
  await page.goto('/clinic/patients');
  await page.getByRole('button', { name: 'Register Patient' }).click();
  await page.getByPlaceholder('e.g. Rahul Sharma').fill(patient);
  await page.getByPlaceholder('+91 98765 43210').fill('9876543210');
  await page.locator('form').getByRole('button', { name: 'Register Patient' }).click();
  await expect(page.getByText(patient, { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText(patient, { exact: true })).toBeVisible();

  await page.goto('/clinic/doctors');
  await expect(page.getByText(legacy, { exact: true })).toBeVisible();
  await page.getByTitle('Delete Doctor').click();
  await expect(page.getByText(legacy, { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add Doctor' }).click();
  await page.getByPlaceholder('e.g. Dr. Ananya Singh').fill(doctor);
  await page.getByPlaceholder('e.g. General Physician, Cardiology').fill('General Medicine');
  await page.locator('form').getByRole('button', { name: 'Add Doctor' }).click();
  await expect(page.getByText(doctor, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Tariff & Services Catalog/ }).click();
  await page.getByRole('button', { name: 'Add Service / Procedure' }).click();
  await page.getByPlaceholder('e.g. Lipid Profile, Ultrasonic Nebulization').fill(service);
  await page.locator('form').getByRole('button', { name: 'Add Service' }).click();
  await expect(page.getByText(service, { exact: true })).toBeVisible();

  await page.goto('/clinic/settings');
  await page.locator('#clinic-name').fill(updatedClinic);
  await page.getByRole('button', { name: 'Save Clinic Settings' }).click();
  await expect(page.getByText('Settings Saved Successfully!')).toBeVisible();

  for (const user of ['viewer', 'restricted', 'shop']) {
    const context = await browser.newContext({ baseURL });
    try {
      const staff = await context.newPage();
      await signIn(staff, user);
      await staff.goto('/clinic/patients');
      if (user === 'viewer') {
        await expect(staff.getByText(patient, { exact: true })).toBeVisible();
        await expect(staff.getByRole('button', { name: 'Register Patient' })).toHaveCount(0);
        await staff.goto('/clinic/doctors');
        await expect(staff.getByText(doctor, { exact: true })).toBeVisible();
        await expect(staff.getByText(legacy, { exact: true })).toHaveCount(0);
        await expect(staff.getByRole('button', { name: 'Add Doctor' })).toHaveCount(0);
        await staff.getByRole('button', { name: /Tariff & Services Catalog/ }).click();
        await expect(staff.getByText(service, { exact: true })).toBeVisible();
        await staff.goto('/clinic/settings');
        await expect(staff.locator('#clinic-name')).toHaveValue(updatedClinic);
        await expect(staff.getByRole('button', { name: 'Save Clinic Settings' })).toBeDisabled();
      } else {
        await expect(staff.getByRole('heading', { name: 'Permission Denied' })).toBeVisible();
        await expect(staff.getByText(patient, { exact: true })).toHaveCount(0);
      }
    } finally {
      await context.close();
    }
  }
});

test('clinic bills and pharmacy stock persist together after a failed write and retry', async ({ page, browser, baseURL }) => {
  await signIn(page, 'editor');
  await page.goto('/clinic/billing');
  const openBill = () => page.getByRole('button', { name: /^New Bill/ }).click();
  const form = page.getByRole('dialog', { name: 'Create Patient Bill & Receipt' });
  const submit = () => form.getByRole('button', { name: 'Generate Bill & Receipt' }).click();
  const receipts = page.getByRole('heading', { name: /Bill & Receipt #/ });
  const db = getFirestore(app);
  const workspace = db.collection('businesses').doc(clinic);

  await openBill();
  await form.getByRole('combobox', { name: 'Patient', exact: true }).selectOption('release-patient');
  await submit();
  await expect(receipts).toBeVisible();
  expect((await workspace.collection('clinic_inventory').doc(pharmacyId).get()).get('currentStock')).toBe(9);
  await page.reload();
  await expect(page.getByRole('row').filter({ hasText: billingPatient })).toHaveCount(1);

  await openBill();
  await form.getByRole('combobox', { name: 'Patient', exact: true }).selectOption('release-patient');
  await form.getByRole('combobox', { name: 'Add from catalog' }).selectOption(`medicine:${pharmacyId}`);
  await form.getByRole('spinbutton', { name: 'Line 2 quantity' }).fill('2.5');
  let blockedRequestId;
  await page.route('**/api/clinic/bill', async route => {
    blockedRequestId = route.request().postDataJSON().requestId;
    const collision = workspace.collection('clinic_stock_adjustments').doc(`bill-${blockedRequestId}-0`);
    await collision.create({ reason: 'Synthetic write failure' });
    let response;
    try {
      response = await route.fetch();
      expect(response.status()).toBe(503);
    } finally {
      await collision.delete();
    }
    await route.fulfill({ response });
  }, { times: 1 });
  await submit();
  await expect(form.getByRole('alert')).toContainText('Retry this form');
  await expect(receipts).toHaveCount(0);
  expect((await workspace.collection('clinic_inventory').doc(pharmacyId).get()).get('currentStock')).toBe(9);
  expect((await workspace.collection('clinic_bills').where('patientId', '==', 'release-patient').get()).size).toBe(1);
  const retryRequest = page.waitForRequest(request => request.url().endsWith('/api/clinic/bill'));
  await submit();
  expect((await retryRequest).postDataJSON().requestId).toBe(blockedRequestId);
  await expect(receipts).toBeVisible();
  const receipt = (await receipts.textContent()).split('#')[1];

  const context = await browser.newContext({ baseURL });
  try {
    const viewer = await context.newPage();
    await signIn(viewer, 'viewer');
    await viewer.goto('/clinic/billing');
    await expect(viewer.getByRole('row').filter({ hasText: billingPatient })).toHaveCount(2);
    await viewer.getByRole('row').filter({ hasText: receipt }).getByTitle('Print Receipt').click();
    await expect(viewer.getByRole('heading', { name: `Bill & Receipt #${receipt}` })).toBeVisible();
    await expect(viewer.getByText('₹552.50', { exact: true }).first()).toBeVisible();
    await viewer.goto('/clinic/inventory');
    await expect(viewer.getByRole('row').filter({ hasText: pharmacyItem }).getByRole('cell', { name: /^6\.5\s*Pcs$/ })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('clinic settlements update aging and survive a failed save, refund, and cancellation', async ({ page, browser, baseURL }) => {
  const workspace = getFirestore(app).collection('businesses').doc(clinic);
  const row = (target, number) => target.getByRole('row').filter({ hasText: number });
  await signIn(page, 'editor');
  await page.goto('/clinic/billing/outstanding');
  await page.getByRole('button', { name: /30 Days \(Critical\)/ }).click();
  await expect(row(page, settlementBill)).toBeVisible();
  await row(page, settlementBill).getByRole('button', { name: 'Collect Payment' }).click();
  const collect = page.getByRole('dialog', { name: 'Collect Outstanding Payment' });
  const confirm = () => collect.getByRole('button', { name: 'Confirm Payment' }).click();
  await collect.getByRole('spinbutton', { name: /Collection Amount/ }).fill('101');
  await confirm();
  await expect(collect.getByRole('alert')).toContainText('₹100.00');
  await collect.getByRole('spinbutton', { name: /Collection Amount/ }).fill('40');
  let failedRequest;
  await page.route('**/api/clinic/settlement', async route => {
    failedRequest = route.request().postDataJSON().requestId;
    const collision = workspace.collection('clinic_audits').doc(`settlement-${failedRequest}`);
    await collision.create({ action: 'synthetic_failure' });
    let response;
    try {
      response = await route.fetch();
      expect(response.status()).toBe(503);
    } finally {
      await collision.delete();
    }
    await route.fulfill({ response });
  }, { times: 1 });
  await confirm();
  await expect(collect.getByRole('alert')).toContainText('Retry this form');
  expect((await workspace.collection('clinic_bills').doc('settle').get()).get('balanceDue')).toBe(100);
  const retry = page.waitForRequest(request => request.url().endsWith('/api/clinic/settlement'));
  await confirm();
  expect((await retry).postDataJSON().requestId).toBe(failedRequest);
  await expect(collect).toHaveCount(0);
  await page.reload();
  await expect(row(page, settlementBill)).toContainText('₹60.00');
  await row(page, settlementBill).getByRole('button', { name: 'Collect Payment' }).click();
  await expect(collect.getByRole('spinbutton', { name: /Collection Amount/ })).toHaveValue('60');
  await confirm();
  await expect(row(page, settlementBill)).toHaveCount(0);

  await page.goto('/clinic/billing');
  await row(page, settlementBill).getByTitle('Issue Refund / Credit Note').click();
  const refund = page.getByRole('dialog', { name: 'Issue Refund / Credit Note' });
  await refund.getByRole('spinbutton').fill('30');
  await refund.getByPlaceholder('e.g. Appointment cancelled by patient').fill('Synthetic partial refund');
  await refund.getByRole('button', { name: 'Confirm Refund' }).click();
  await expect(refund).toHaveCount(0);
  await expect(row(page, settlementBill)).toContainText('₹70.00');
  await row(page, settlementBill).getByTitle('Issue Refund / Credit Note').click();
  await expect(refund.getByRole('spinbutton')).toHaveValue('70');
  await refund.getByPlaceholder('e.g. Appointment cancelled by patient').fill('Synthetic remainder refund');
  await refund.getByRole('button', { name: 'Confirm Refund' }).click();
  await expect(row(page, settlementBill)).toContainText(/refunded/i);

  await row(page, cancellationBill).getByTitle('Cancel Invoice').click();
  const cancellation = page.getByRole('dialog', { name: 'Cancel Invoice Audit' });
  await cancellation.getByPlaceholder('e.g. Duplicate entry by mistake').fill('Synthetic cancellation');
  await cancellation.getByRole('button', { name: 'Cancel Bill' }).click();
  await expect(row(page, cancellationBill)).toContainText(/cancelled/i);
  const patient = await workspace.collection('clinic_patients').doc('settlement-patient').get();
  expect(patient.get('outstandingBalance')).toBe(0);
  expect(patient.get('totalSpent')).toBe(0);
  const records = await workspace.collection('clinic_payments').where('patientId', '==', 'settlement-patient').get();
  expect(records.docs.map(doc => doc.get('kind')).sort()).toEqual(['payment', 'payment', 'refund', 'refund']);

  const context = await browser.newContext({ baseURL });
  try {
    const viewer = await context.newPage();
    await signIn(viewer, 'viewer');
    await viewer.goto('/clinic/billing/outstanding');
    await expect(row(viewer, cancellationBill)).toHaveCount(0);
    await expect(row(viewer, settlementBill)).toHaveCount(0);
    await viewer.goto('/clinic/audit');
    await expect(viewer.getByText(`Refunded ₹70.00 on bill #${settlementBill}`)).toBeVisible();
    await expect(viewer.getByText(`Cancelled bill #${cancellationBill}`)).toBeVisible();
  } finally {
    await context.close();
  }
});

test('clinic purchases, adjustments, and expenses are visible from a second session', async ({ page, browser, baseURL }) => {
  await signIn(page, 'editor');
  await page.goto('/clinic/vendors');
  await expect(page.getByText(operationsSupplier, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Purchase Invoices/ }).click();
  await page.getByRole('button', { name: 'Record Purchase Bill' }).click();
  const purchase = page.getByRole('dialog', { name: 'Record Supplier Purchase Invoice' });
  await purchase.getByRole('combobox').first().selectOption(operationsSupplierId);
  await purchase.getByPlaceholder('e.g. AMS-45821').fill('OPS-RELEASE-1');
  await purchase.getByRole('combobox', { name: 'Stock item 1' }).selectOption(operationsItemId);
  await purchase.getByRole('spinbutton').first().fill('2.5');
  await page.route('**/api/clinic/operations', route => route.fulfill({
    status: 503, json: { error: 'Could not confirm the clinic save. Retry this form with the same details.' },
  }), { times: 1 });
  const save = purchase.getByRole('button', { name: 'Save Purchase & Restock' });
  await save.click();
  await expect(purchase.getByRole('alert')).toContainText('Retry this form');
  await expect(purchase.getByPlaceholder('e.g. AMS-45821')).toHaveValue('OPS-RELEASE-1');
  await save.click();
  await expect(purchase).toHaveCount(0);
  await expect(page.getByRole('row').filter({ hasText: 'OPS-RELEASE-1' })).toHaveCount(1);
  await expect(page.getByText('₹35.50', { exact: true })).toBeVisible();

  await page.goto('/clinic/inventory');
  const item = page.getByRole('row').filter({ hasText: operationsItem });
  await expect(item.getByRole('cell', { name: /^6\.5\s*Pcs$/ })).toBeVisible();
  await item.getByRole('button', { name: 'Adjust' }).click();
  const adjustment = page.getByRole('dialog', { name: 'Adjust Stock Level' });
  await adjustment.getByRole('spinbutton').fill('1.25');
  await adjustment.getByRole('button', { name: 'Update Stock' }).click();
  await expect(adjustment).toHaveCount(0);
  await expect(item.getByRole('cell', { name: /^5\.25\s*Pcs$/ })).toBeVisible();

  await page.goto('/clinic/expenses');
  await page.getByRole('button', { name: 'Record Expense' }).click();
  const expense = page.getByRole('dialog', { name: 'Record Clinic Expense' });
  await expense.getByPlaceholder('0.00').fill('175.25');
  await expense.getByPlaceholder('e.g. BSES, Landlord, Chemist').fill('Synthetic Operations Payee');
  await expense.getByRole('button', { name: 'Save Expense' }).click();
  await expect(expense).toHaveCount(0);

  const context = await browser.newContext({ baseURL });
  try {
    const viewer = await context.newPage();
    await signIn(viewer, 'viewer');
    await viewer.goto('/clinic/vendors');
    await expect(viewer.getByText('₹31.50', { exact: true })).toBeVisible();
    await viewer.getByRole('button', { name: /Purchase Invoices/ }).click();
    await expect(viewer.getByRole('button', { name: 'Record Purchase Bill' })).toBeDisabled();
    await expect(viewer.getByRole('row').filter({ hasText: 'OPS-RELEASE-1' })).toHaveCount(1);
    await viewer.goto('/clinic/inventory');
    await expect(viewer.getByRole('row').filter({ hasText: operationsItem }).getByRole('cell', { name: /^5\.25\s*Pcs$/ })).toBeVisible();
    await viewer.goto('/clinic/expenses');
    await expect(viewer.getByRole('row').filter({ hasText: 'Synthetic Operations Payee' })).toContainText('175.25');
    await viewer.goto('/clinic/audit');
    await expect(viewer.getByText(/Recorded purchase OPS-RELEASE-1/)).toBeVisible();
    await expect(viewer.getByText(/Reduced 1.25 of Synthetic Operations Stock/)).toBeVisible();
    await expect(viewer.getByText(/Recorded ₹175.25 for Medical Supplies/)).toBeVisible();
  } finally {
    await context.close();
  }
});

test('clinic finance reconciles a signed-in patient journey, CSVs, expiry, and audit attribution', async ({ page }) => {
  await signIn(page, 'finance');
  await page.goto('/clinic/patients');
  await page.getByRole('button', { name: 'Register Patient' }).click();
  await page.getByPlaceholder('e.g. Rahul Sharma').fill(financePatient);
  await page.getByPlaceholder('+91 98765 43210').fill('9876543234');
  await page.locator('form').getByRole('button', { name: 'Register Patient' }).click();
  await expect(page.getByText(financePatient, { exact: true })).toBeVisible();

  await page.goto('/clinic/billing');
  await page.getByRole('button', { name: /^New Bill/ }).click();
  const bill = page.getByRole('dialog', { name: 'Create Patient Bill & Receipt' });
  const patientSelect = bill.getByRole('combobox', { name: 'Patient', exact: true });
  const patientOption = patientSelect.getByRole('option', { name: new RegExp(financePatient) });
  await patientSelect.selectOption(await patientOption.getAttribute('value'));
  await bill.locator('input[type="date"]').fill(financeDate);
  await bill.getByRole('spinbutton', { name: 'Line 1 unit price' }).fill('200');
  await bill.getByRole('combobox', { name: 'Line 1 GST rate' }).selectOption('5');
  await bill.getByRole('checkbox', { name: /Full/ }).uncheck();
  await bill.getByPlaceholder('0.00').fill('50');
  await bill.getByRole('button', { name: 'Generate Bill & Receipt' }).click();
  const receipt = page.getByRole('heading', { name: /Bill & Receipt #/ });
  await expect(receipt).toBeVisible();
  const number = (await receipt.textContent()).split('#')[1];
  await page.reload();
  const row = page.getByRole('row').filter({ hasText: number });
  await row.getByRole('button', { name: 'Collect Due' }).click();
  const collect = page.getByRole('dialog', { name: 'Collect Outstanding Payment' });
  await expect(collect.getByRole('spinbutton', { name: /Collection Amount/ })).toHaveValue('160');
  await collect.getByRole('button', { name: 'Confirm Payment' }).click();
  await expect(collect).toHaveCount(0);

  async function csv(buttonName) {
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: buttonName, exact: true }).click();
    const download = await downloadPromise;
    const result = Papa.parse(await readFile(await download.path(), 'utf8'), { delimiter: ',', skipEmptyLines: true });
    expect(result.errors).toEqual([]);
    return result.data;
  }

  await page.goto('/clinic/cashflow');
  await expect(page.getByText('₹170.00', { exact: true })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: financeDoctor })).toContainText('₹50.00');

  await page.goto('/clinic/reports');
  await page.getByLabel('Clinic report date').fill(financeDate);
  await expect(page.getByText('₹170.00', { exact: true })).toBeVisible();
  const dayRows = await csv('Export CSV');
  expect(dayRows).toEqual(expect.arrayContaining([
    ['Collections', '210'], ['Refunds', '0'], ['Supplier Payments', '30'], ['Operating Expenses', '10'], ['Net Cash Flow', '170'],
    [number, financePatient, financeDoctor, '210', '210', '0', 'paid'],
  ]));
  await page.getByRole('button', { name: 'Doctor Revenue', exact: true }).click();
  expect(await csv('Export CSV')).toContainEqual([financeDoctor, 'General Medicine', '1', '25', '200', '50', '150']);
  await page.getByRole('button', { name: 'Inventory Valuation', exact: true }).click();
  expect(await csv('Export CSV')).toContainEqual(['Finance Expired Sample', 'expired', '2000-01-01', 'Expired', '3', 'Pcs', '12', '20', '36']);

  await page.goto('/clinic/gst');
  await page.getByLabel('GST reporting month').fill(financeDate.slice(0, 7));
  await expect(page.getByRole('table', { name: 'Outward GST' }).getByRole('row').filter({ hasText: '5%' })).toContainText('₹10.00');
  expect(await csv('Export GST Report (CSV)')).toEqual(expect.arrayContaining([
    ['Outward GST on invoices', '10'], ['Inward GST on purchases', '2.5'], ['Recorded GST difference', '7.5'],
    ['5', '200', '10'], ['5', '50', '2.5'],
  ]));

  await page.goto('/clinic/inventory');
  await page.getByRole('button', { name: /Expired or Due Within 60 Days/ }).click();
  const expiryRow = name => page.getByRole('row').filter({ hasText: name });
  await expect(expiryRow('Finance Expired Sample').getByText('Expired', { exact: true })).toBeVisible();
  await expect(expiryRow('Finance Near Expiry Sample').getByText('Near Expiry', { exact: true })).toBeVisible();
  await expect(expiryRow('Finance Future Expiry Sample')).toHaveCount(0);

  await page.goto('/clinic/audit');
  await expect(page.getByText(`Posted bill #${number}`, { exact: true })).toBeVisible();
  await expect(page.getByText(`Collected ₹160.00 on bill #${number}`, { exact: true })).toBeVisible();
  await expect(page.getByTitle('Account ID: clinic-release-finance')).toHaveCount(2);
});
