import { test, expect } from '@playwright/test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

test.use({ viewport: { width: 320, height: 680 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

test('mobile purchase search resumes a legacy upgrade and pages through same-day bills', async ({ page }) => {
  expect(process.env.FIREBASE_AUTH_EMULATOR_HOST).toBe('127.0.0.1:9099');
  expect(process.env.FIRESTORE_EMULATOR_HOST).toBe('127.0.0.1:8080');
  const button = name => page.getByRole('button', { name, exact: true });
  const email = 'purchase-mobile@example.test';
  await page.goto('/signup');
  await page.locator('#biz-name').fill('Purchase mobile test');
  await page.locator('#biz-industry').selectOption('retail');
  await button('Continue to Contact Info').tap();
  await page.locator('#admin-name').fill('Test owner');
  await page.locator('#admin-phone').fill('9876543210');
  await button('Secure Account').tap();
  await page.locator('#admin-email').fill(email);
  await page.locator('#admin-password').fill('Sample-test-2026!');
  await button('Create Account').tap();
  await expect(page.getByRole('link', { name: 'Create first invoice' })).toBeVisible({ timeout: 30000 });

  const app = initializeApp({ projectId: 'demo-udyammitra-release' }, 'purchase-search-test');
  try {
    const db = getFirestore(app);
    const { uid } = await getAuth(app).getUserByEmail(email);
    const id = (await db.collection('users').doc(uid).get()).get('currentBusinessId');
    const biz = db.collection('businesses').doc(id);
    expect((await biz.get()).get('ownerId')).toBe(uid);
    for (let offset = 0; offset < 1201; offset += 200) {
      const batch = db.batch();
      for (let n = offset; n < Math.min(offset + 200, 1201); n++) {
        const number = 'BILL-' + String(n).padStart(4, '0');
        const preview = { number, partyName: 'Batch Supplier', status: 'paid', grandTotal: 10, amountPaid: 10 };
        const date = '2026-12-01';
        batch.set(biz.collection('transactions').doc(number), {
          ...preview, date, type: 'purchase_invoice', items: [], partyId: 'vendor',
        });
        batch.set(biz.collection('_purchaseIndex').doc(number), {
          date, preview, number: number.toLowerCase(), customer: 'batch supplier', terms: ['batch'], due: 0,
        });
      }
      await batch.commit();
    }
    await biz.collection('_purchaseTotals').doc('progress').set({ ready: true, numbersReserved: true });
    let retries = 0;
    page.on('response', response => {
      if (response.url().includes('/api/purchases/overview') && response.status() === 202) retries++;
    });
    await page.goto('/purchases');
    const search = page.getByLabel('Search bills');
    await search.fill('atch supp');
    await expect(page.getByText(/Preparing bill search/)).toBeVisible({ timeout: 25000 });
    await expect(page.locator('tbody tr')).toHaveCount(50, { timeout: 45000 });
    expect(retries).toBeGreaterThanOrEqual(2);
    const box = await search.boundingBox();
    const icon = await search.locator('..').locator('svg').boundingBox();
    expect(Math.abs(box.y + box.height / 2 - icon.y - icon.height / 2)).toBeLessThan(2);
    await page.getByRole('navigation', { name: 'Bill pages' }).getByRole('button', { name: 'Next' }).tap();
    const link = number => page.getByRole('link', { name: 'View bill BILL-' + number, exact: true });
    await expect(link('1150')).toBeVisible();
    await search.fill('ill-0194');
    await expect(link('0194')).toBeVisible();
    await expect(page.locator('tbody tr')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  } finally {
    await deleteApp(app);
  }
});
