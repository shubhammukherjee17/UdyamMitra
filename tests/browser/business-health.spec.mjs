import { test, expect } from '@playwright/test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

test.use({ viewport: { width: 320, height: 680 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

test('owner sees prioritized health warnings on mobile and can refresh after resolving them', async ({ page }) => {
  expect(process.env.FIREBASE_AUTH_EMULATOR_HOST).toBe('127.0.0.1:9099');
  expect(process.env.FIRESTORE_EMULATOR_HOST).toBe('127.0.0.1:8080');
  const button = name => page.getByRole('button', { name, exact: true });
  const email = 'health-mobile-' + Date.now() + '@example.test';
  await page.goto('/signup');
  await page.locator('#biz-name').fill('Health mobile test');
  await page.locator('#biz-industry').selectOption('retail');
  await button('Continue to Contact Info').tap();
  await page.locator('#admin-name').fill('Test owner');
  await page.locator('#admin-phone').fill('9876543210');
  await button('Secure Account').tap();
  await page.locator('#admin-email').fill(email);
  await page.locator('#admin-password').fill('Sample-test-2026!');
  await button('Create Account').tap();
  await expect(page.getByRole('link', { name: 'Create first invoice' })).toBeVisible({ timeout: 30000 });

  const app = initializeApp({ projectId: 'demo-udyammitra-release' }, 'health-test');
  try {
    const db = getFirestore(app);
    const { uid } = await getAuth(app).getUserByEmail(email);
    const id = (await db.collection('users').doc(uid).get()).get('currentBusinessId');
    const biz = db.collection('businesses').doc(id);
    expect((await biz.get()).get('ownerId')).toBe(uid);
    const today = await page.evaluate(() => new Intl.DateTimeFormat('sv-SE').format(new Date()));
    const panel = page.getByRole('region', { name: 'Business health' });
    await expect(panel.getByText('Building history')).toBeVisible();
    const yesterday = new Date(Date.parse(today) - 86400000).toISOString();
    const base = { date: yesterday, status: 'unpaid', amountPaid: 0, partyId: 'p', partyName: 'Sample', subTotal: 100,
      grandTotal: 100, items: [{ itemId: 'i', quantity: 1, name: 'Rice', netAmount: 100, purchasePrice: 30 }] };
    const sales = biz.collection('transactions').doc('sale');
    const account = biz.collection('bank_accounts').doc('cash');
    const batch = db.batch();
    batch.set(sales, { ...base, type: 'sale_invoice', number: 'S1', dueDate: yesterday });
    batch.set(biz.collection('transactions').doc('bill'), { ...base, type: 'purchase_invoice', number: 'P1' });
    batch.set(account, { name: 'Cash', type: 'cash', openingBalance: 20, currentBalance: 20 });
    batch.set(biz.collection('items').doc('i'), { name: 'Rice', type: 'product', unit: 'PCS', salePrice: 100,
      purchasePrice: 30, currentStock: 6, lowStockAlertLimit: 2 });
    await batch.commit();
    await button('Refresh records').tap();
    await expect(panel.getByText('Action needed', { exact: true })).toBeVisible();
    await expect(panel.getByText('41/100')).toBeVisible();
    await expect(panel.locator('ol')).toContainText('Peak gap ₹80.00');
    await expect(panel.locator('ol')).toContainText('₹100.00 overdue');
    await expect(panel.locator('ol a').first()).toHaveAttribute('href', '/reports?view=forecast');
    await panel.locator('summary').tap();
    await expect(panel.getByText(/An urgent warning caps/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await sales.update({ amountPaid: 100, status: 'paid' });
    await account.update({ currentBalance: 120 });
    await button('Refresh records').tap();
    await expect(panel.getByText('100/100')).toBeVisible();
    await expect(panel.getByText(/Peak gap/)).toHaveCount(0);
    await sales.update({ items: [{ ...base.items[0], purchasePrice: 0 }] });
    await button('Refresh records').tap();
    await expect(panel.getByText(/Score paused/)).toBeVisible();
    await expect(panel.getByText('100/100')).toHaveCount(0);
  } finally {
    await deleteApp(app);
  }
});
