import { chromium, expect } from '@playwright/test';

// Run explicitly after promotion. No signup, customer records or external provider calls.
const baseURL = 'https://udyammitra.vercel.app';
const paths = ['/', '/login', '/signup', '/forgot-password', '/api-docs', '/community', '/gst-guide',
  '/help-center', '/integrations', '/privacy-policy', '/refund-policy', '/security', '/terms-of-service', '/account'];
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });

async function smoke(width) {
  const page = await browser.newPage({ baseURL, viewport: { width, height: width === 360 ? 780 : 860 },
    isMobile: width === 360, hasTouch: width === 360, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.name));
  page.setDefaultTimeout(20000);
  for (const path of paths) {
    const response = await page.goto(path);
    expect(response.status(), path).toBe(200);
    await expect(page.locator('body')).not.toContainText(/Application error|This page could not be found/);
    if (path === '/') {
      await expect(page.getByRole('link', { name: 'Start for free' })).toHaveAttribute('href', '/signup');
      await expect(page.locator('body')).not.toContainText(/Acme Corp|Join thousands|major Indian payment gateways/);
      await page.getByRole('link', { name: 'Test Starter checkout' }).click();
      await expect(page.getByRole('heading', { name: 'Starter subscription' })).toBeVisible();
      await expect(page.getByText(/No real money/).first()).toBeVisible();
      await page.goto('/');
      await page.getByRole('link', { name: 'Start for free' }).click();
      await expect(page).toHaveURL(/\/signup$/);
    }
    if (path === '/signup') {
      await page.locator('#biz-name').fill('Preview workspace');
      await page.locator('#biz-industry').selectOption('clinic');
      await expect(page.getByText(/Includes patient records/)).toBeVisible();
      await page.locator('#biz-industry').selectOption('services');
      await expect(page.getByText(/No opening stock needed/)).toBeVisible();
      await page.getByText('Add GSTIN (optional)').click();
      await expect(page.locator('#biz-gstin')).toBeVisible();
      await page.getByRole('button', { name: 'Continue to Contact Info' }).click();
      await page.locator('#admin-name').fill('Preview');
      await page.locator('#admin-phone').fill('0000000000');
      await page.getByRole('button', { name: 'Secure Account' }).click();
      await page.getByLabel('Show password').check();
      await expect(page.locator('#admin-password')).toHaveAttribute('type', 'text');
      // Leave before entering credentials or submitting the account form.
    }
    if (path === '/login') await expect(page.getByLabel('Keep me signed in')).not.toBeChecked();
    if (path === '/privacy-policy') await expect(page.locator('body')).toContainText('two document counts');
    if (path === '/refund-policy') await expect(page.locator('body')).toContainText('collects no payment');
    if (path === '/help-center') {
      for (const term of ['refund', 'GST', 'payment', 'backup', 'password', 'invoice']) {
        await page.getByRole('searchbox').fill(term);
        await expect(page.locator('summary').first()).toBeVisible();
      }
      await page.getByText('Create or download a sales invoice', { exact: true }).click();
      await page.getByRole('link', { name: 'Open Sales' }).click();
      await expect(page).toHaveURL(/\/login\?next=sales$/);
    }
  }
  for (const protectedPath of ['/dashboard', '/reports/performance', '/purchases', '/sales/collections', '/inventory', '/inventory/new']) {
    await page.goto(protectedPath);
    await expect(page).toHaveURL(/\/login(?:\?|$)/);
    await expect(page.getByLabel('Keep me signed in')).toBeVisible();
  }
  expect(errors).toEqual([]);
  console.log(width, 'px •', paths.length, 'public pages and key journeys passed');
  if (width === 360) {
    for (const path of ['/api/briefing', '/api/reports/performance', '/api/sales/overview', '/api/purchases/overview', '/api/inventory/monitor', '/api/billing', '/api/billing/webhook', '/api/collections', '/api/chat', '/api/ai/financial-intelligence', '/api/tax-assistant']) {
      const result = await page.request.post(path, { data: {} });
      expect(result.status(), path).toBe(401);
    }
    // Probe authentication without starting any scheduled job.
    for (const path of ['/api/reminders/cron', '/api/reminders/catch-up', '/api/reminders/final-pass']) {
      const result = await page.request.head(path);
      expect(baseURL.startsWith('https:') ? [401] : [401, 503], path).toContain(result.status());
    }
    const summary = await page.request.get('/api/approvals?tab=summary');
    expect(summary.status()).toBe(401);
    console.log('Reminder cron and catch-up, daily briefings, profitability, sales and purchase search, stock monitoring, billing, approvals, collections and three AI endpoints rejected signed-out requests');
  }
  await page.close();
}

try {
  await Promise.all([smoke(360), smoke(1366)]);
} finally {
  await browser.close();
}
