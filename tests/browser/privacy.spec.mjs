import { test, expect } from '@playwright/test';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 780 } });

test('account privacy lifecycle persists preferences, downloads personal data, cancels and signs out', async ({ page }) => {
  await page.goto('/signup');
  await page.locator('#biz-name').fill('Mobile Test');
  await page.locator('#biz-industry').selectOption('retail');
  await page.getByRole('button', { name: 'Continue to Contact Info' }).tap();
  await page.locator('#admin-name').fill('Mobile Tester');
  await page.locator('#admin-phone').fill('9876543200');
  await page.getByRole('button', { name: 'Secure Account' }).tap();
  await page.locator('#admin-email').fill('private-demo@example.test');
  await page.locator('#admin-password').fill('Mobile-test-2026!');
  await page.getByRole('button', { name: 'Create Account' }).tap();
  await expect(page).toHaveURL(/\/dashboard$/);
  await checkAccount(page, 'Mobile-test-2026!', 'private-demo@example.test');
});

async function checkAccount(page, password, email) {
  const button = name => page.getByRole('button', { name, exact: true });
  const verify = async () => {
    await page.getByLabel('Current password').fill(password);
    await button('Verify and continue').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/account');
  await expect(button('Disable cloud AI')).toBeVisible();
  await button('Disable cloud AI').click();
  await verify();
  await page.reload();
  await expect(button('Enable cloud AI')).toBeVisible();
  await button('Download personal data').click();
  const download = page.waitForEvent('download');
  await verify();
  const file = await download;
  const chunks = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk);
  const parsed = JSON.parse(Buffer.concat(chunks).toString());
  expect(parsed.account.email).toBe(email);
  expect(parsed.privacy.cloud).toBe(false);
  expect(Object.hasOwn(parsed, 'businesses')).toBe(false);
  await file.delete();
  await button('Request deletion').click();
  await page.getByLabel('Type DELETE').fill('DELETE');
  await verify();
  await expect(page.getByText(/Pending review/)).toBeVisible();
  await page.reload();
  await button('Cancel deletion request').click();
  await verify();
  await expect(button('Enable cloud AI')).toBeVisible();
  await button('Enable cloud AI').click();
  await verify();
  await expect(button('Disable cloud AI')).toBeVisible();
  await expect(page.getByText(/Deletion cancelled/)).toBeVisible();
  await button('Sign out everywhere').click();
  await page.getByLabel('Current password').fill(password);
  await button('Verify and continue').click();
  await expect(page.getByRole('link', { name: 'Sign in to manage your account' })).toBeVisible();
}
