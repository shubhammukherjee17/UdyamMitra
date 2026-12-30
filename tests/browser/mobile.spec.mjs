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
  const insights = [];
  page.on('request', req => { if (req.url().endsWith('/financial-intelligence')) insights.push(req.url()); });
  await page.goto('/tools/ai-insights');
  await expect(page.getByText(/No posted sales or purchases/)).toBeVisible();
  expect(insights).toEqual([]);
  await fits(page);
  const tax = [];
  await page.route('**/api/tax-assistant', async route => {
    tax.push(route.request().postDataJSON());
    await route.fulfill({ json: { reply: 'Synthetic guidance' } });
  });
  await page.goto('/tools/tax-assistant');
  await expect(page.getByText('Recorded difference')).toBeVisible();
  await fits(page);
  expect(tax).toEqual([]);
  await page.getByLabel('Tax question', { exact: true }).fill('Explain GST');
  await page.getByRole('button', { name: 'Send tax question' }).tap();
  await expect(page.getByText('Synthetic guidance')).toBeVisible();
  expect(Object.keys(tax[0]).sort()).toEqual(['businessId', 'message']);
});

async function checkWorkspace(page) {
  const button = name => page.getByRole('button', { name, exact: true });
  const nav = page.getByRole('navigation', { name: 'Mobile workspace navigation' });
  await expect(nav).toBeVisible();
  await fits(page);
  const today = nav.getByRole('link', { name: 'Today' });
  await expect(today).toHaveAttribute('aria-current', 'page');
  await page.getByRole('link', { name: 'Add expense', exact: true }).tap();
  await expect(button('Save Expense')).toBeVisible();
  await fits(page);
  await page.goto('/dashboard');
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
  const sharing = page.getByRole('checkbox', { name: /Include names/ });
  await expect(sharing).not.toBeChecked();
  const outbound = [];
  await page.route('**/api/chat', async route => {
    outbound.push(route.request().postDataJSON());
    await route.fulfill({ json: { reply: 'Synthetic response ' + outbound.length } });
  });
  for (const optIn of [false, true, false]) {
    if (optIn) await sharing.check();
    const count = outbound.length;
    await page.getByLabel('Message assistant').fill('Suggest a creative storefront strategy for next quarter.');
    await button('Send message').tap();
    await expect.poll(() => outbound.length).toBe(count + 1);
    await expect(sharing).toBeEnabled();
    await expect(sharing).not.toBeChecked();
    expect(outbound[count].shareWorkspace).toBe(optIn);
    expect(Object.hasOwn(outbound[count], 'context')).toBe(optIn);
    expect(Object.hasOwn(outbound[count], 'history')).toBe(optIn);
  }
  await page.getByLabel('Message assistant').fill('Show sales today');
  await button('Send message').tap();
  await expect(page.getByRole('link', { name: 'Open reports' })).toBeVisible();
  expect(outbound).toHaveLength(3);
  await sharing.check();
  await button('Close assistant').tap();
  await button('Open AI Business Assistant').tap();
  await expect(sharing).not.toBeChecked();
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

test('signup, help, checkout and sign-in destinations reflect the available product', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Start for free' }).tap();
  await expect(page).toHaveURL(/\/signup$/);
  await page.goto('/help-center');
  for (const word of ['GST', 'payment', 'refund', 'password', 'backup', 'invoice']) {
    await page.getByRole('searchbox').fill(word);
    await expect(page.locator('summary').first()).toBeVisible();
  }
  await page.getByText('Create or download a sales invoice').tap();
  await page.getByRole('link', { name: 'Open Sales' }).tap();
  await expect(page).toHaveURL(/\/login\?next=sales$/);
  await expect(page.getByLabel('Keep me signed in')).not.toBeChecked();
  await page.goto('/refund-policy');
  await expect(page.getByText(/collects no payment/)).toBeVisible();
});

test('test subscription retains plan through signup, requires consent and supports cancellation', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  let sub = null;
  await page.route('**/api/billing', async route => {
    const body = route.request().postDataJSON();
    if (body.action === 'create') {
      expect(body.consent).toBe(true);
      expect(body.plan).toBe('professional-monthly');
      sub = { id: 'sub_Test', plan: body.plan, url: 'https://rzp.io/i/mock', status: 'created', paid: 0 };
    }
    if (body.action === 'cancel') sub = { ...sub, status: 'cancelled' };
    await route.fulfill({ json: { subscription: sub } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Monthly', exact: true }).tap();
  await page.getByRole('link', { name: 'Test Professional checkout' }).tap();
  await expect(page.getByText(/299 monthly/)).toBeVisible();
  await fits(page);
  await page.getByRole('link', { name: 'Create an account' }).tap();
  await page.locator('#biz-name').fill('Test Shop');
  await page.locator('#biz-industry').selectOption('retail');
  await page.getByRole('button', { name: 'Continue to Contact Info' }).tap();
  await page.locator('#admin-name').fill('Test Owner');
  await page.locator('#admin-phone').fill('9876543200');
  await page.getByRole('button', { name: 'Secure Account' }).tap();
  await page.locator('#admin-email').fill('billing-mobile@example.test');
  await page.locator('#admin-password').fill('Mobile-test-2026!');
  await page.getByRole('button', { name: 'Create Account' }).tap();
  const prepare = page.getByRole('button', { name: 'Prepare Razorpay test checkout' });
  await expect(prepare).toBeVisible();
  await expect(prepare).toBeDisabled();
  await page.getByRole('checkbox').check();
  await prepare.tap();
  await expect(page.getByRole('link', { name: /Open Razorpay/ })).toHaveAttribute('href', 'https://rzp.io/i/mock');
  sub = { ...sub, status: 'active', paid: 1 };
  await page.getByRole('button', { name: 'Refresh status' }).tap();
  await expect(page.getByText('1 of 12 test charges recorded')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel test subscription' }).tap();
  await page.getByRole('button', { name: 'Confirm cancellation' }).tap();
  await expect(page.getByText(/monthly · cancelled/)).toBeVisible();
  await fits(page);
});

test('private response policies and self-hosted homepage fonts', async ({ page }) => {
  const externalFonts = [];
  page.on('request', request => {
    if (['fonts.googleapis.com', 'fonts.gstatic.com'].includes(new URL(request.url()).hostname)) {
      externalFonts.push(request.url());
    }
  });
  const response = await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  expect(externalFonts).toEqual([]);
  expect(response.headers()['referrer-policy']).toBe('no-referrer');
  expect(response.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(response.headers()['permissions-policy']).toContain('microphone=()');
  expect(response.headers()['x-powered-by']).toBeUndefined();
  for (const route of ['/share/report/demo-unpublished', '/api/team/invite', '/api/sales/overview']) {
    const isApi = route.startsWith('/api/');
    const res = await page.request.fetch(route, { method: isApi ? 'POST' : 'GET' });
    expect(res.status()).toBe(isApi ? 401 : 200);
    expect(res.headers()['cache-control']).toContain('no-store');
    expect(res.headers()['x-robots-tag']).toContain('noindex');
  }
});
