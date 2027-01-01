import { test, expect } from '@playwright/test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

test.use({ viewport: { width: 320, height: 680 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

test('large inventory filters and fractional godown transfers work on a small phone', async ({ page }) => {
  expect(process.env.FIREBASE_AUTH_EMULATOR_HOST).toBe('127.0.0.1:9099');
  expect(process.env.FIRESTORE_EMULATOR_HOST).toBe('127.0.0.1:8080');
  const button = name => page.getByRole('button', { name, exact: true });
  const field = name => page.locator('[name="' + name + '"]');
  const email = 'inventory-mobile@example.test';
  await page.goto('/signup');
  await page.locator('#biz-name').fill('Inventory mobile test');
  await page.locator('#biz-industry').selectOption('retail');
  await button('Continue to Contact Info').tap();
  await page.locator('#admin-name').fill('Test owner');
  await page.locator('#admin-phone').fill('9876543210');
  await button('Secure Account').tap();
  await page.locator('#admin-email').fill(email);
  await page.locator('#admin-password').fill('Sample-test-2026!');
  await button('Create Account').tap();
  await expect(page.getByRole('link', { name: 'Create first invoice' })).toBeVisible({ timeout: 30000 });

  const app = initializeApp({ projectId: 'demo-udyammitra-release' }, 'inventory-test');
  try {
    const db = getFirestore(app);
    const { uid } = await getAuth(app).getUserByEmail(email);
    const id = (await db.collection('users').doc(uid).get()).get('currentBusinessId');
    const biz = db.collection('businesses').doc(id);
    expect((await biz.get()).get('ownerId')).toBe(uid);
    for (let i = 0; i < 1200; i += 300) {
      const batch = db.batch();
      if (!i) for (const name of ['north', 'south']) {
        batch.set(biz.collection('godowns').doc(name), { name, isDefault: name === 'north' });
      }
      for (let n = i; n < i + 300; n++) {
        batch.create(biz.collection('items').doc('stock' + n), {
          name: 'Package ' + n, barcode: 'ZX' + n, type: 'product', unit: 'PCS', taxRate: 0,
          salePrice: 10, purchasePrice: 8, lowStockAlertLimit: 2, currentStock: n === 201 ? 1 : 10,
          stockByGodown: [{ godownId: 'north', quantity: 5 }],
        });
      }
      await batch.commit();
    }

    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const day = offset => new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10);
    const history = db.batch();
    history.update(biz.collection('items').doc('stock1197'), { batchExpiry: day(4), batchNumber: 'Lot 3' });
    for (let age = 1; age <= 70; age++) history.create(biz.collection('transactions').doc(), {
      date: day(-age), type: 'sale_invoice', status: 'paid',
      items: ['stock1197', 'stock1198'].map(itemId => ({ itemId, quantity: 0.5 })),
    });
    await history.commit();
    await biz.collection('parties').doc('supply').set({ type: 'vendor', name: 'West Supplies' });
    await biz.collection('transactions').doc('price').set({
      type: 'purchase_invoice', partyId: 'supply', status: 'paid', date: new Date().toISOString(),
      items: [{ itemId: 'stock1199', quantity: 2, unit: 'PCS', rate: 8, discount: 2, netAmount: 14, taxRate: 0 }],
    });
    await page.goto('/inventory');
    await expect(page.getByText('1200 of 1200 items')).toBeVisible();
    await expect(page.locator('tbody tr')).toHaveCount(50);
    const sale = biz.collection('transactions').doc();
    await sale.set({ type: 'sale_invoice', status: 'paid', date: new Date().toISOString(),
      items: [{ itemId: 'stock1199', quantity: 60 }] });
    await button('Stock monitor').tap();
    await expect(page.getByText('1200 of 1200 products')).toBeVisible();
    await button('Demand forecast').tap();
    await page.getByLabel('Search demand forecast').fill('ZX1198');
    await expect(page.getByText('Expected demand 15 PCS', { exact: true })).toBeVisible();
    await expect(page.getByText(/Short by 5 PCS/)).toBeVisible();
    await page.getByLabel('Forecast horizon').selectOption('7');
    await expect(page.getByText('Expected demand 3.5 PCS')).toBeVisible();
    await page.getByRole('button', { name: /Check expiry/ }).tap();
    await expect(page.getByText(/8 PCS at risk/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await button('Plan with forecast').tap();
    await page.getByLabel('Safety days').fill('15');
    await button('Update plan').tap();
    await expect(page.getByText('Buy 8 PCS now')).toBeVisible();
    await button('Back to outlook').tap();
    await page.getByLabel('Stock outlook filter').selectOption('urgent');
    await expect(page.getByText('1 of 1200 products')).toBeVisible();
    await expect(page.getByText(/5 days left · Est. stockout/)).toBeVisible();
    await page.getByLabel('Search monitored products').fill('ZX1199');
    await expect(page.getByRole('link', { name: 'Package 1199' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await biz.collection('transactions').doc('partial').set({
      type: 'purchase_order', status: 'partially_billed', date: new Date().toISOString(), dueDate: '2020-01-01',
      items: [{ itemId: 'stock1199', quantity: 8 }], orderReceivedUnits: [3000000],
    });
    await button('Plan purchases').tap();
    await expect(page.getByText('Buy 33 PCS now')).toBeVisible();
    await expect(page.getByText(/5 overdue/)).toBeVisible();
    await page.getByLabel('Days between orders').fill('10');
    await button('Update plan').tap();
    await expect(page.getByText('Buy 25 PCS now')).toBeVisible();
    await page.getByLabel('Search purchase plan').fill('ZX1199');
    const product = page.getByRole('checkbox', { name: 'Package 1199' });
    await product.tap();
    await expect(product).toBeChecked();
    await expect(button('Review order (1/100)')).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await button('Review order (1/100)').tap();
    await expect(field('items.0.quantity')).toHaveValue('25');
    await button('Cancel').tap();
    await button('Compare suppliers').tap();
    await expect(page.getByText(/175.00 including tax.*25.00 below catalog/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.route('**/api/inventory/monitor', route => route.fulfill({ status: 503 }), { times: 1 });
    await button('Refresh supplier prices').tap();
    await expect(page.getByText(/Supplier comparison unavailable/)).toBeVisible();
    await expect(button('Review order with West Supplies')).toHaveCount(0);
    await button('Compare suppliers').tap();
    await button('Review order with West Supplies').tap();
    await expect(field('items.0.rate')).toHaveValue('7');
    await expect(field('partyId')).toHaveValue('supply');
    await button('Save PO').tap();
    await expect(page).toHaveURL(/\/purchases\/orders$/);
    const orders = await biz.collection('transactions').where('status', '==', 'sent').get();
    expect(orders.size).toBe(1);
    expect(orders.docs[0].get('grandTotal')).toBe(175);
    expect(orders.docs[0].get('partyId')).toBe('supply');
    expect(orders.docs[0].get('items')[0].itemId).toBe('stock1199');
    await page.goto('/inventory');
    await button('Stock monitor').tap();
    await button('Plan purchases').tap();
    await expect(page.getByText(/0 to buy/)).toBeVisible();
    await button('Back to outlook').tap();
    await page.getByLabel('Stock outlook filter').selectOption('urgent');
    await page.getByLabel('Search monitored products').fill('ZX1199');
    await expect(page.getByText('1 of 1200 products')).toBeVisible();
    await page.route('**/api/inventory/monitor', route => route.fulfill({ status: 503 }), { times: 1 });
    await button('Refresh outlook').tap();
    await expect(page.getByText(/Stock outlook unavailable/)).toBeVisible();
    await expect(page.getByText(/5 days left/)).toHaveCount(0);
    await sale.update({ status: 'cancelled' });
    await button('Refresh outlook').tap();
    await expect(page.getByText('0 of 1200 products')).toBeVisible();
    await button('Items & Stock').tap();
    await page.getByLabel('Filter inventory').selectOption('check');
    await expect(page.getByText('Godown quantities exceed total stock')).toBeVisible();
    await page.getByLabel('Filter inventory').selectOption('all');
    await page.getByLabel('Search inventory').fill('ZX1199');
    await expect(page.getByText('1 of 1200 items')).toBeVisible();
    await button('Stock Transfers').tap();
    await expect(field('itemId').locator('option')).toHaveCount(101);
    await page.getByLabel('Find product for transfer').fill('zx1199');
    await field('itemId').selectOption('stock1199');
    await field('fromGodownId').selectOption('north');
    await field('toGodownId').selectOption('south');
    await field('quantity').fill('0.123456');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    page.on('dialog', dialog => dialog.accept());
    await button('Transfer Stock').tap();
    const ref = biz.collection('items').doc('stock1199');
    await expect.poll(async () => (await ref.get()).get('stockRevision')).toBe(1);
    const after = (await ref.get()).data();
    expect(after.currentStock).toBe(10);
    expect(after.stockByGodown.map(x => x.quantity)).toEqual([4.876544, 0.123456]);

    await button('Items & Stock').tap();
    await page.getByTitle('Adjust Stock', { exact: true }).tap();
    await button('Set Quantity (Absolute)').tap();
    await page.getByLabel('New stock count').fill('7');
    await ref.update({ currentStock: 11, stockRevision: 2 });
    await button('Confirm').tap();
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Stock changed');
    expect((await ref.get()).get('currentStock')).toBe(11);
  } finally {
    await deleteApp(app);
  }
});
