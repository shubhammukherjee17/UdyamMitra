import { test, expect } from '@playwright/test';

test.use({ hasTouch: true, isMobile: true, reducedMotion: 'reduce' });

async function fits(page) {
  await expect.poll(() => page.evaluate(() => {
    const main = document.querySelector('main');
    return Math.max(document.documentElement.scrollWidth - innerWidth,
      main ? main.scrollWidth - main.clientWidth : 0);
  })).toBeLessThanOrEqual(1);
}

for (const [width, height] of [[320, 640], [740, 360], [768, 1024]]) {
  test(`public navigation and demo at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await fits(page);
    await expect(page.locator('#demo .recharts-wrapper')).toHaveCount(0);
    const menu = page.getByRole('button', { name: 'Open menu' });
    await menu.tap();
    const login = page.locator('#landing-menu').getByRole('link', { name: 'Log in' });
    await expect(login).toHaveAttribute('href', '/login');
    await login.focus();
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
    await menu.tap();
    await page.locator('#landing-menu').getByRole('link', { name: 'Demo' }).tap();
    await expect(page.locator('#demo .recharts-wrapper')).toBeVisible();
    await fits(page);
  });
}

test('mobile dashboard, assistant, search and transaction navigation', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/signup');
  await page.locator('#biz-name').fill('Mobile Test');
  await page.locator('#biz-industry').selectOption('retail');
  await page.getByRole('button', { name: 'Continue to Contact Info' }).tap();
  await page.locator('#admin-name').fill('Mobile Tester');
  await page.locator('#admin-phone').fill('9876543200');
  await page.getByRole('button', { name: 'Secure Account' }).tap();
  await page.locator('#admin-email').fill('mobile-demo@example.test');
  await page.locator('#admin-password').fill('Mobile-test-2026!');
  await page.getByRole('button', { name: 'Create Account' }).tap();
  await expect(page).toHaveURL(/\/dashboard$/);
  await checkWorkspace(page);
});

async function checkWorkspace(page) {
  const button = name => page.getByRole('button', { name, exact: true });
  const nav = page.getByRole('navigation', { name: 'Mobile workspace navigation' });
  await expect(nav).toBeVisible();
  await fits(page);
  await button('Month-by-Month').tap();
  await page.getByLabel('Cash flow month').selectOption('1');
  await button('All Time / Total').tap();
  await expect(button('All Time / Total')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[aria-label="Message assistant"]')).toHaveCount(0);
  await button('Open AI Business Assistant').tap();
  await expect(button('Close assistant')).toBeFocused();
  await page.getByLabel('Message assistant').fill('draft');
  await page.keyboard.press('Escape');
  await expect(button('Open AI Business Assistant')).toBeFocused();
  await button('Open AI Business Assistant').tap();
  await expect(page.getByLabel('Message assistant')).toHaveValue('draft');
  await button('Close assistant').tap();
  await button('Search workspace').tap();
  await expect(page.getByLabel('Search invoices, parties, or items')).toBeVisible();
  await button('Close search').tap();
  for (const [name, field] of [['Sales', 'Search invoices'], ['Purchases', 'Search bills'], ['Items', 'Search inventory']]) {
    await nav.getByRole('link', { name }).tap();
    const input = page.getByRole('searchbox', { name: field });
    await expect(input).toBeVisible();
    await expect(input).toHaveCSS('font-size', '16px');
    await fits(page);
    if (name !== 'Items') {
      await page.getByLabel('Exact number').check();
      await expect(page.getByLabel('Exact number')).toBeChecked();
    }
  }
  await nav.getByRole('button', { name: 'More' }).tap();
  await button('Close workspace menu').tap();
}
