import { test, expect } from '@playwright/test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

test.use({ viewport: { width: 320, height: 680 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

test('owner enables reads and stops daily briefings on mobile', async ({ page }) => {
  expect(process.env.FIREBASE_AUTH_EMULATOR_HOST).toBe('127.0.0.1:9099');
  expect(process.env.FIRESTORE_EMULATOR_HOST).toBe('127.0.0.1:8080');
  const button = name => page.getByRole('button', { name, exact: true });
  const email = 'brief-mobile-' + Date.now() + '@example.test';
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

  const app = initializeApp({ projectId: 'demo-udyammitra-release' }, 'briefing-test');
  try {
    const db = getFirestore(app);
    const { uid } = await getAuth(app).getUserByEmail(email);
    const id = (await db.collection('users').doc(uid).get()).get('currentBusinessId');
    const biz = db.collection('businesses').doc(id);
    expect((await biz.get()).get('ownerId')).toBe(uid);
    const today = new Date(Date.now() + 19800000).toISOString().slice(0,10);
    const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0,10);
    await biz.collection('transactions').doc('invoice').set({
      date:yesterday, dueDate:today, status:'partially_paid', type:'sale_invoice',
      partyId:'p', partyName:'Buyer', items:[], number:'S1', subTotal:120,
      discountTotal:20, grandTotal:118, amountPaid:18,
    });
    const panel = page.getByRole('region',{name:'Daily briefing'});
    await button('Enable daily briefing').tap();
    await expect(panel.getByText(/Confirm .*100\.00 in collections/)).toBeVisible();
    await page.getByRole('button',{name:/^Notifications, .* unread/}).tap();
    await page.getByRole('link',{name:/Daily briefing .*1 unread/}).tap();
    await button('Mark briefing read').tap();
    await expect(panel.getByText(/IST · Read/)).toBeVisible();
    await page.reload();
    await expect(panel.getByText(/IST · Read/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await button('Turn off briefings').tap();
    await button('Stop and delete').tap();
    await expect(button('Enable daily briefing')).toBeVisible();
    expect((await biz.collection('_reminderSchedules').doc('owner-daily').get()).exists).toBe(false);
  } finally { await deleteApp(app); }
});
