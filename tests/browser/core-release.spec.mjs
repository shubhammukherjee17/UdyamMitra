import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import Papa from 'papaparse';

const ownerEmail = 'release-owner@example.test';
const staffEmail = 'release-staff@example.test';
const password = 'Release-test-2026!';
const supplier = 'Release Supplier';
const customer = 'Release Customer';
const item = 'Release Widget';
const billNumber = 'RELEASE-BILL-01';
const invoiceNumber = 'RELEASE-SALE-01';
const secondInvoiceNumber = 'RELEASE-SALE-02';
const authCodes = 'http://127.0.0.1:9099/emulator/v1/projects/demo-udyammitra-release/oobCodes';

const field = (page, name) => page.locator(`[name="${name}"]`);
const row = (page, text) => page.getByRole('row').filter({ hasText: text });
const stockCell = (page, quantity) => row(page, item).getByRole('cell', { name: `${quantity} PCS`, exact: true });

async function addParty(page, name, type) {
  await page.goto('/parties/new');
  await field(page, 'type').selectOption(type);
  await field(page, 'name').fill(name);
  await field(page, 'phone').fill(type === 'vendor' ? '9876543211' : '9876543212');
  await page.getByRole('button', { name: 'Save Party' }).click();
  await expect(page).toHaveURL(/\/parties$/);
}

async function verifyStaffEmail(page) {
  const response = await page.request.get(authCodes);
  expect(response.ok()).toBe(true);
  const { oobCodes } = await response.json();
  const verification = oobCodes.find(code => code.email === staffEmail && code.requestType === 'VERIFY_EMAIL');
  expect(verification).toBeDefined();
  const link = new URL(verification.oobLink);
  expect(link.origin).toBe('http://127.0.0.1:9099');
  const verificationPage = await page.context().newPage();
  const verificationResponse = await verificationPage.goto(link.href);
  expect(verificationResponse?.ok()).toBe(true);
  await verificationPage.close();
}

test('owner and billing staff complete the core business journey', async ({ page: owner, browser, baseURL, timezoneId }) => {
  const staffContext = await browser.newContext({ baseURL, timezoneId });
  try {
    const staff = await staffContext.newPage();

    await test.step('Owner creates a workspace, contacts and stock item', async () => {
      await owner.goto('/signup');
      await owner.locator('#biz-name').fill('Release Test Traders');
      await owner.locator('#biz-industry').selectOption('retail');
      await owner.getByRole('button', { name: 'Continue to Contact Info' }).click();
      await owner.locator('#admin-name').fill('Release Owner');
      await owner.locator('#admin-phone').fill('9876543210');
      await owner.getByRole('button', { name: 'Secure Account' }).click();
      await owner.locator('#admin-email').fill(ownerEmail);
      await owner.locator('#admin-password').fill(password);
      await owner.getByRole('button', { name: 'Create Account' }).click();
      await expect(owner).toHaveURL(/\/dashboard$/);

      await addParty(owner, supplier, 'vendor');
      await addParty(owner, customer, 'customer');
      await owner.getByRole('navigation', { name: 'Workspace navigation' }).getByRole('link', { name: 'Items' }).click();
      await owner.getByRole('button', { name: 'Add Item', exact: true }).click();
      await field(owner, 'name').fill(item);
      await field(owner, 'purchasePrice').fill('50');
      await field(owner, 'openingStock').fill('5');
      await owner.getByRole('button', { name: 'Save Item' }).click();
      await expect(owner).toHaveURL(/\/inventory$/);
      await expect(stockCell(owner, 5)).toBeVisible();
    });

    await test.step('Owner posts a purchase and confirms received stock after reload', async () => {
      await owner.goto('/purchases/new');
      await field(owner, 'partyId').selectOption({ label: supplier });
      await field(owner, 'number').fill(billNumber);
      await field(owner, 'items.0.itemId').selectOption({ label: item });
      await field(owner, 'items.0.quantity').fill('4');
      await owner.getByRole('button', { name: 'Save Purchase Bill' }).click();
      await expect(row(owner, billNumber)).toBeVisible();
      await owner.goto('/inventory');
      await expect(stockCell(owner, 9)).toBeVisible();
    });

    await test.step('Owner invites a billing executive who verifies and joins', async () => {
      await owner.goto('/settings/team');
      await owner.getByRole('button', { name: 'Add Employee' }).click();
      await owner.getByPlaceholder('employee@company.com').fill(staffEmail);
      await owner.getByRole('button', { name: 'Send Invitation' }).click();
      await expect(owner.getByRole('heading', { name: 'Send Invitation Email' })).toBeVisible();
      await owner.getByRole('button', { name: 'Close', exact: true }).click();
      await owner.bringToFront();
      await owner.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      await owner.getByTitle('Copy login instructions for employee').click();
      await expect(owner.getByRole('button', { name: 'Copied' })).toBeVisible();
      const instructions = await owner.evaluate(() => navigator.clipboard.readText());
      const loginUrl = instructions.match(/https?:\/\/\S+$/)?.[0];
      expect(loginUrl).toBe('http://127.0.0.1:3100/login?team=1');

      await staff.goto(loginUrl);
      await staff.getByRole('button', { name: 'Create an account with the invited email' }).click();
      await staff.locator('#email').fill(staffEmail);
      await staff.locator('#password').fill(password);
      await staff.getByRole('button', { name: /^Create account/ }).click();
      await expect(staff.getByRole('status')).toContainText('Verification email sent');
      await verifyStaffEmail(staff);
      await staff.getByRole('button', { name: /verified my email|open workspace/i }).click();
      await expect(staff).toHaveURL(/\/dashboard$/);
      await owner.reload();
      await expect(owner.getByText(staffEmail, { exact: true })).toBeVisible();
      for (const route of ['/purchases/new', '/inventory/new', '/reports', '/settings/team']) {
        await staff.goto(route);
        await expect(staff.getByRole('heading', { name: 'Permission Denied' })).toBeVisible();
      }
    });

    await test.step('Staff opens the saved workspace even when membership discovery omits the record', async () => {
      expect(process.env.FIREBASE_AUTH_EMULATOR_HOST).toBe('127.0.0.1:9099');
      expect(process.env.FIRESTORE_EMULATOR_HOST).toBe('127.0.0.1:8080');
      const app = initializeApp({ projectId: 'demo-udyammitra-release' }, 'core-release-membership-fixture');
      try {
        const { uid } = await getAuth(app).getUserByEmail(staffEmail);
        const db = getFirestore(app);
        const profile = db.collection('users').doc(uid);
        const businessId = (await profile.get()).get('currentBusinessId');
        expect(typeof businessId).toBe('string');
        const member = db.collection('businesses').doc(businessId).collection('members').doc(uid);
        const legacy = db.batch();
        legacy.update(profile, { businesses: FieldValue.delete() });
        legacy.update(member, { uid: FieldValue.delete() });
        await legacy.commit();
      } finally {
        await deleteApp(app);
      }
    });

    await test.step('Staff issues an invoice and collects payment', async () => {
      await staff.goto('/sales/new');
      await field(staff, 'partyId').selectOption({ label: customer });
      await field(staff, 'number').fill(invoiceNumber);
      await field(staff, 'items.0.itemId').selectOption({ label: item });
      await field(staff, 'items.0.quantity').fill('2');
      await field(staff, 'items.0.rate').fill('100');
      await staff.getByRole('button', { name: 'Save Invoice' }).click();
      await row(staff, invoiceNumber).getByTitle('View details').click();
      await staff.getByRole('link', { name: 'Record Payment' }).click();
      await staff.getByRole('button', { name: 'Set to Max' }).click();
      await expect(field(staff, 'amount')).toHaveValue('236');
      await staff.getByRole('button', { name: 'Record Payment' }).click();
      await expect(staff).toHaveURL(/\/sales\/[^/]+$/);
      await expect(staff.locator('aside').getByText('paid', { exact: true })).toBeVisible();
      await expect(staff.getByRole('link', { name: 'Record Payment' })).toHaveCount(0);
      await owner.goto('/inventory');
      await expect(stockCell(owner, 7)).toBeVisible();
    });

    await test.step('Staff issues a second invoice for the same customer and item', async () => {
      await staff.goto('/sales/new');
      await field(staff, 'partyId').selectOption({ label: customer });
      await field(staff, 'number').fill(secondInvoiceNumber);
      await field(staff, 'items.0.itemId').selectOption({ label: item });
      await field(staff, 'items.0.quantity').fill('1');
      await field(staff, 'items.0.rate').fill('100');

      // A hosting-layer error can return an empty response before the invoice endpoint runs.
      await staff.route('**/api/sales/invoice', route => route.fulfill({ status: 500 }), { times: 1 });
      const saveInvoice = staff.getByRole('button', { name: 'Save Invoice' });
      await saveInvoice.click();
      await expect(staff.getByText(/The invoice service is unavailable/)).toBeVisible();
      await expect(field(staff, 'number')).toHaveValue(secondInvoiceNumber);
      await saveInvoice.click();
      await expect(row(staff, secondInvoiceNumber)).toHaveCount(1);
      await expect(row(staff, invoiceNumber)).toHaveCount(1);
      await owner.goto('/inventory');
      await expect(stockCell(owner, 6)).toBeVisible();
    });

    await test.step('Owner downloads and checks the Day Book CSV', async () => {
      await owner.goto('/reports');
      await owner.getByRole('button', { name: 'Day Book', exact: true }).click();
      await expect(row(owner, invoiceNumber)).toBeVisible();
      await owner.getByRole('button', { name: 'Export Options' }).click();
      const downloadPromise = owner.waitForEvent('download');
      await owner.getByRole('button', { name: 'Export as CSV' }).click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toMatch(/^day_book_\d{4}_\d{2}_\d{2}_to_\d{4}_\d{2}_\d{2}_\d+\.csv$/);
      const csv = await readFile(await download.path(), 'utf8');
      const { data, errors } = Papa.parse(csv, { header: true });
      expect(errors).toEqual([]);
      expect(data).toHaveLength(4);
      expect(data).toEqual(expect.arrayContaining([
        expect.objectContaining({ Type: 'sale invoice', Reference: invoiceNumber, Amount: '236' }),
        expect.objectContaining({ Type: 'sale invoice', Reference: secondInvoiceNumber, Amount: '118' }),
        expect.objectContaining({ Type: 'purchase invoice', Reference: billNumber, Amount: '236' }),
        expect.objectContaining({ Type: 'payment in', 'Party / Notes': customer, Amount: '236' }),
      ]));
    });
    await test.step('Staff accepts a quotation and converts it after a lost response without deducting stock twice', async () => {
      const number = 'QUO-BROWSER';
      await staff.goto('/sales');
      await staff.getByRole('link', { name: 'Quotations', exact: true }).click();
      await staff.getByRole('link', { name: 'Create Quotation' }).click();
      await field(staff, 'partyId').selectOption({ label: customer });
      await field(staff, 'number').fill(number);
      await field(staff, 'items.0.itemId').selectOption({ label: item });
      await field(staff, 'items.0.rate').fill('100');
      await staff.getByRole('button', { name: 'Save Quotation' }).click();
      await expect(staff.getByRole('heading', { name: `Quotation ${number}` })).toBeVisible();
      await expect(staff).toHaveURL(/\/sales\/quotations\/quote-[^/]+$/);
      const quotationUrl = staff.url();
      await expect(staff.getByText('draft', { exact: true })).toBeVisible();
      await staff.getByRole('button', { name: 'Mark Accepted' }).click();
      await expect(staff.getByText('accepted', { exact: true })).toBeVisible();
      await owner.goto('/inventory');
      await expect(stockCell(owner, 6)).toBeVisible();

      await staff.route('**/api/sales/quotation', async route => {
        const response = await route.fetch();
        expect(response.status()).toBe(200);
        await route.abort();
      }, { times: 1 });
      const convert = staff.getByRole('button', { name: 'Convert to Invoice' });
      await convert.click();
      await expect(staff.getByRole('alert').filter({ hasText: /fetch|network/i })).toBeVisible();
      await convert.click();
      await expect(staff.getByText('converted', { exact: true })).toBeVisible();
      await staff.getByRole('link', { name: 'View Invoice' }).click();
      await staff.getByRole('link', { name: 'View source quotation' }).click();
      await expect(staff).toHaveURL(quotationUrl);
      await staff.reload();
      await expect(staff.getByText('converted', { exact: true })).toBeVisible();
      await staff.getByRole('link', { name: 'Back to Quotations' }).click();
      await expect(row(staff, number).getByText('converted', { exact: true })).toBeVisible();
      await owner.goto('/inventory');
      await expect(stockCell(owner, 5)).toBeVisible();
    });
    await test.step('Staff and owner post partial and final returns on both original documents', async () => {
      async function postQuantity(page, quantity, noteType) {
        await page.getByRole('button', { name: 'Record Return' }).click();
        await page.getByLabel(/Return quantity for Release Widget/).fill(String(quantity));
        await page.getByRole('button', { name: `Post ${noteType}` }).click();
        await expect(page.getByText(new RegExp(`${noteType} [A-Z0-9-]+ posted\\.`))).toBeVisible();
      }

      await staff.goto('/sales');
      await row(staff, invoiceNumber).getByTitle('View details').click();
      await postQuantity(staff, 1, 'Credit Note');
      await owner.goto('/inventory');
      await expect(stockCell(owner, 6)).toBeVisible();
      await postQuantity(staff, 1, 'Credit Note');
      await staff.reload();
      await expect(staff.getByText(/Credit Note CN-/)).toHaveCount(2);
      await expect(staff.getByRole('button', { name: 'Record Return' })).toHaveCount(0);
      await owner.reload();
      await expect(stockCell(owner, 7)).toBeVisible();

      await owner.goto('/purchases');
      await owner.getByRole('link', { name: `View bill ${billNumber}` }).click();
      await postQuantity(owner, 1, 'Debit Note');
      await expect(owner.getByText('Balance due', { exact: true }).locator('xpath=following-sibling::dd[1]')).toHaveText('₹177.00');
      await postQuantity(owner, 3, 'Debit Note');
      await expect(owner.getByText('Balance due', { exact: true }).locator('xpath=following-sibling::dd[1]')).toHaveText('₹0.00');
      await owner.goto('/inventory');
      await expect(stockCell(owner, 3)).toBeVisible();

      await owner.goto('/reports');
      await owner.getByRole('button', { name: 'Day Book', exact: true }).click();
      await expect(owner.getByRole('cell', { name: 'sales credit note', exact: true })).toHaveCount(2);
      await expect(owner.getByRole('cell', { name: 'purchase debit note', exact: true })).toHaveCount(2);
    });
  } finally {
    await staffContext.close();
  }
});
