import { test, expect } from '@playwright/test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

test.use({ viewport: { width: 320, height: 680 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

test('owner can compare profit, filter losses and see expense growth on a phone', async ({ page }) => {
  expect(process.env.FIREBASE_AUTH_EMULATOR_HOST).toBe('127.0.0.1:9099');
  expect(process.env.FIRESTORE_EMULATOR_HOST).toBe('127.0.0.1:8080');
  const button = name => page.getByRole('button', { name, exact: true });
  const email = 'profit-mobile-' + Date.now() + '@example.test';
  await page.goto('/signup');
  await page.locator('#biz-name').fill('Profit mobile test');
  await page.locator('#biz-industry').selectOption('retail');
  await button('Continue to Contact Info').tap();
  await page.locator('#admin-name').fill('Test owner');
  await page.locator('#admin-phone').fill('9876543210');
  await button('Secure Account').tap();
  await page.locator('#admin-email').fill(email);
  await page.locator('#admin-password').fill('Sample-test-2026!');
  await button('Create Account').tap();
  await expect(page.getByRole('link', { name: 'Create first invoice' })).toBeVisible({ timeout: 30000 });

  const app = initializeApp({ projectId: 'demo-udyammitra-release' }, 'profit-test');
  try {
    const db = getFirestore(app);
    const { uid } = await getAuth(app).getUserByEmail(email);
    const id = (await db.collection('users').doc(uid).get()).get('currentBusinessId');
    const biz = db.collection('businesses').doc(id);
    expect((await biz.get()).get('ownerId')).toBe(uid);
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const prior = new Date(Date.parse(today) - 31 * 86400000).toISOString();
    const batch = db.batch();
    for (let i = 0; i < 21; i++) {
      batch.set(biz.collection('transactions').doc('sale' + i), {
        type: 'sale_invoice', date: today, subTotal: 100, discountTotal: 0, status: 'unpaid',
        partyId: 'party', partyName: 'Ashok', number: 'S' + i, taxAmountTotal: 18, grandTotal: 118,
        items: [{ itemId: 'item' + i, name: 'Product ' + i, quantity: 1, netAmount: 100, purchasePrice: i ? 60 : 150 }],
      });
    }
    for (const [date, amount] of [[today, 180], [prior, 100]]) {
      batch.set(biz.collection('expenses').doc(), { date, amount, categoryName: 'Rent', categoryId: 'rent' });
    }
    await batch.commit();
    await page.goto('/reports');
    const bridge = page.getByRole('region', { name: 'Sales reconciliation' });
    for (const amount of ['₹2,100.00', '₹378.00', '₹2,478.00']) await expect(bridge).toContainText(amount);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.goto('/reports/performance');
    await expect(page.getByText('₹570.00', { exact: true })).toBeVisible();
    await expect(page.getByText(/Rent rose by/)).toContainText('₹80.00');
    await button('Next').tap();
    await expect(page.getByRole('listitem').filter({ hasText: 'Product 0' })).toBeVisible();
    await page.getByLabel('Filter performance').selectOption('focus');
    await expect(page.getByText('1 result', { exact: true })).toBeVisible();
    await button('Customers').tap();
    await page.getByLabel('Search performance').fill('ash');
    await expect(page.getByRole('listitem').filter({ hasText: 'Ashok' })).toContainText('₹750.00');
    await page.getByRole('button', { name: 'Expenses', exact: true }).tap();
    await expect(page.getByRole('listitem').filter({ hasText: 'Rent' })).toContainText('₹180.00');
    await button('7 days').tap();
    await expect(page.getByText(/Rent rose by/)).toContainText('₹180.00');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  } finally {
    await deleteApp(app);
  }
});
