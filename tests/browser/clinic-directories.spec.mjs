import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { expect, test } from '@playwright/test';

const projectId = 'demo-udyammitra-release';
const clinic = 'release-clinic';
const retail = 'release-shop';
const password = 'Clinic-release-test-2026!';
const patient = 'Synthetic Release Patient';
const doctor = 'Dr Synthetic Release';
const service = 'Synthetic Release Consultation';
const updatedClinic = 'Release Clinic Updated';
const legacy = 'Synthetic Legacy Doctor';
const users = {
  editor: { business: clinic, level: 'edit' },
  viewer: { business: clinic, level: 'view' },
  restricted: { business: clinic, level: 'none' },
  shop: { business: retail, level: 'edit' },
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
  batch.set(db.doc(`businesses/${clinic}/clinic_settings/general`), { clinicName: 'Release Clinic', billPrefix: 'CLN' });
  batch.set(db.doc(`businesses/${clinic}/clinic_doctors/legacy-firestore-key`), {
    id: 'doc-old-id', name: legacy, specialization: 'General Medicine', registrationNumber: '',
    consultationFee: 300, commissionPercent: 0, isActive: true,
  });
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
