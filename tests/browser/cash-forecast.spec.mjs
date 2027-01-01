import { test, expect } from '@playwright/test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

test.use({ viewport: { width: 320, height: 680 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

test('owner can stress test cash without changing the ledger on a small phone', async ({ page }) => {
  expect(process.env.FIREBASE_AUTH_EMULATOR_HOST).toBe('127.0.0.1:9099');
  expect(process.env.FIRESTORE_EMULATOR_HOST).toBe('127.0.0.1:8080');
  const button = name => page.getByRole('button', { name, exact: true });
  const email = 'cash-mobile-' + Date.now() + '@example.test';
  await page.goto('/signup');
  await page.locator('#biz-name').fill('Cash mobile test');
  await page.locator('#biz-industry').selectOption('retail');
  await button('Continue to Contact Info').tap();
  await page.locator('#admin-name').fill('Test owner');
  await page.locator('#admin-phone').fill('9876543210');
  await button('Secure Account').tap();
  await page.locator('#admin-email').fill(email);
  await page.locator('#admin-password').fill('Sample-test-2026!');
  await button('Create Account').tap();
  await expect(page.getByRole('link', { name: 'Create first invoice' })).toBeVisible({ timeout: 30000 });

  const app = initializeApp({ projectId: 'demo-udyammitra-release' }, 'cash-test');
  try {
    const db = getFirestore(app);
    const { uid } = await getAuth(app).getUserByEmail(email);
    const id = (await db.collection('users').doc(uid).get()).get('currentBusinessId');
    const biz = db.collection('businesses').doc(id);
    expect((await biz.get()).get('ownerId')).toBe(uid);
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const base = { date: today, status: 'unpaid', items: [], amountPaid: 0, partyId: 'sample', partyName: 'Sample' };
    const ledger = biz.collection('transactions');
    await ledger.doc('sale').set({ ...base, type: 'sale_invoice', number: 'S1', grandTotal: 200, dueDate: today });
    await ledger.doc('bill').set({ ...base, type: 'purchase_invoice', number: 'P1', grandTotal: 150 });
    await biz.collection('recurring_schedules').doc('rent').set({
      kind: 'expenses', status: 'active', template: { amount: 20 }, frequency: 'monthly',
      nextDate: today, startDate: today, sourceId: 'source', timeZone: 'Asia/Kolkata',
    });
    await page.goto('/reports?view=forecast');
    const panel = page.locator('section').filter({ has: button('Cash flow forecast') });
    await panel.getByLabel('Opening cash').fill('100');
    await panel.getByRole('textbox', { name: 'Reserve (₹)' }).fill('50');
    await panel.getByLabel('Forecast period').selectOption('7');
    await expect(panel.getByText('Projected cash stays at or above reserve')).toBeVisible();
    await expect(panel.getByText(/If no additional/)).toContainText('₹120.00');
    await panel.getByLabel('Collection delay').selectOption('7');
    await expect(panel.getByText(/First below reserve/)).toContainText('Peak gap ₹120.00');
    await panel.getByLabel('Forecast period').selectOption('90');
    await panel.getByText('Daily cash breakdown').tap();
    await expect(panel.locator('tbody tr')).toHaveCount(90);
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await panel.getByRole('textbox', { name: 'Reserve (₹)' }).fill('-1');
    await expect(panel.getByRole('alert')).toBeVisible();
    expect((await ledger.doc('bill').get()).get('amountPaid')).toBe(0);
    expect((await ledger.get()).size).toBe(2);
  } finally {
    await deleteApp(app);
  }
});
