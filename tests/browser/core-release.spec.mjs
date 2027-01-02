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
const stockCell = (page, quantity) => {
  const stock = String(quantity).replace('.', '\\s*\\.\\s*');
  return row(page, item).getByRole('cell', { name: new RegExp(`^${stock} PCS$`) });
};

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
      await expect(staff.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
      await expect(staff.getByRole('region', { name: 'Daily briefing' })).toHaveCount(0);
      await expect(staff.getByRole('region', { name: 'Business health' })).toHaveCount(0);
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
      await staff.getByLabel('On credit', { exact: true }).check();
      await staff.getByRole('button', { name: 'Save Invoice' }).click();
      await expect(staff.getByText(invoiceNumber, { exact: true }).first()).toBeVisible();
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
      await staff.getByLabel('On credit', { exact: true }).check();
      const saveInvoice = staff.getByRole('button', { name: 'Save Invoice' });
      await saveInvoice.click();
      await expect(staff.getByText(/The invoice service is unavailable/)).toBeVisible();
      await expect(field(staff, 'number')).toHaveValue(secondInvoiceNumber);
      await saveInvoice.click();
      await staff.getByRole('link', { name: 'Back to Invoices' }).click();
      await expect(row(staff, secondInvoiceNumber)).toHaveCount(1);
      await expect(row(staff, invoiceNumber)).toHaveCount(1);
      await owner.goto('/inventory');
      await expect(stockCell(owner, 6)).toBeVisible();
    });

    await test.step('Owner compares a payment, reverses it and reinstates it with reasons', async () => {
      await owner.goto('/reports');
      await owner.getByRole('link', { name: 'Financial history' }).click();
      for (const [event, action] of [['Customer payment', 'reverse'], ['Reversed payment', 'reinstate']]) {
        await owner.getByRole('button', { name: new RegExp(event + ' · ' + invoiceNumber) }).click();
        await expect(owner.getByRole('heading', { name: 'Before' })).toBeVisible();
        const approve = owner.getByRole('button', { name: 'Approve and ' + action + ' payment' });
        await expect(approve).toBeDisabled();
        await owner.getByLabel('Correction reason').fill('Verified by owner ' + action);
        await approve.click();
        await expect(owner.getByText(/Recorded in financial history/)).toBeVisible();
      }
    });

    await test.step('Owner downloads and checks the Day Book CSV', async () => {
      await owner.goto('/reports');
      const health = owner.getByRole('region', { name: 'Financial health' });
      await health.getByRole('button', { name: 'Run check' }).click();
      await expect(health.getByText('No discrepancies found')).toBeVisible();
      await health.getByRole('button', { name: 'Enable daily checks' }).click();
      await expect(health.getByText('Daily checks on')).toBeVisible();
      await owner.reload();
      await expect(health.getByText('No discrepancies found')).toBeVisible();
      await health.getByRole('button', { name: /Financial health/ }).click();
      await health.getByRole('button', { name: 'Disable daily checks' }).click();
      await expect(health.getByText('Daily checks off')).toBeVisible();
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
    await test.step('Owner receives one purchase order across two bills and verifies the outstanding quantities', async () => {
      const orderNumber = 'RELEASE-PO-01';
      await owner.goto('/purchases/orders/new');
      await field(owner, 'partyId').selectOption({ label: supplier });
      await field(owner, 'number').fill(orderNumber);
      await field(owner, 'items.0.itemId').selectOption({ label: item });
      await field(owner, 'items.0.quantity').fill('4');
      await field(owner, 'items.0.discount').fill('8');
      await owner.getByRole('button', { name: 'Send PO' }).click();
      await owner.getByRole('link', { name: `View order ${orderNumber}` }).click();
      const orderHeading = owner.getByRole('heading', { name: `Purchase Order ${orderNumber}` });
      await expect(orderHeading).toBeVisible();
      const orderUrl = owner.url();
      const quantity = owner.getByRole('spinbutton', { name: /Quantity received for Release Widget/ });
      const poLine = owner.getByRole('row').filter({ has: owner.getByRole('rowheader', { name: item }) });
      const receive = owner.getByRole('link', { name: 'Receive Items' });

      await receive.click();
      await expect(quantity).toHaveValue('4');
      await field(owner, 'number').fill('RELEASE-RECEIPT-1');
      await quantity.fill('1.5');
      await expect(field(owner, 'items.0.discount')).toHaveValue('3');
      await owner.getByRole('button', { name: 'Save Purchase Bill' }).click();
      await expect(owner.getByRole('heading', { name: 'RELEASE-RECEIPT-1' })).toBeVisible();
      await owner.getByRole('link', { name: `Purchase order ${orderNumber}` }).click();
      await expect(owner).toHaveURL(orderUrl);
      await owner.reload();
      await expect(poLine.getByRole('cell')).toHaveText(['4', '1.5', '2.5']);
      await expect(owner.getByText('partially billed', { exact: true })).toBeVisible();
      await owner.goto('/inventory');
      await expect(stockCell(owner, 4.5)).toBeVisible();

      await owner.goto(orderUrl);
      await receive.click();
      await expect(quantity).toHaveValue('2.5');
      await expect(field(owner, 'items.0.discount')).toHaveValue('5');
      await field(owner, 'number').fill('RELEASE-RECEIPT-2');
      await owner.getByRole('button', { name: 'Save Purchase Bill' }).click();
      await expect(owner.getByRole('heading', { name: 'RELEASE-RECEIPT-2' })).toBeVisible();
      await owner.getByRole('link', { name: `Purchase order ${orderNumber}` }).click();
      await expect(owner).toHaveURL(orderUrl);
      await owner.reload();
      await expect(poLine.getByRole('cell')).toHaveText(['4', '4', '0']);
      await expect(owner.getByText('fully billed', { exact: true })).toBeVisible();
      await expect(owner.getByRole('link', { name: 'RELEASE-RECEIPT-1' })).toBeVisible();
      await expect(owner.getByRole('link', { name: 'RELEASE-RECEIPT-2' })).toBeVisible();
      await expect(receive).toHaveCount(0);
      await owner.goto('/inventory');
      await expect(stockCell(owner, 7)).toBeVisible();
    });

    await test.step('Owner imports a statement twice and reconciles an exact receipt and a manually matched expense', async () => {
      const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      const app = initializeApp({ projectId: 'demo-udyammitra-release' }, 'reconcile-browser-fixture');
      try {
        const { uid } = await getAuth(app).getUserByEmail(ownerEmail);
        const db = getFirestore(app);
        const business = (await db.collection('users').doc(uid).get()).get('currentBusinessId');
        expect(typeof business).toBe('string');
        const root = db.collection('businesses').doc(business);
        await root.collection('expenseCategories').doc('reconcile-browser-category').set({ name: 'Reconciliation bank expense', type: 'indirect' });
        await root.collection('expenses').doc('reconcile-browser-fee').set({
          date: '2026-12-01T00:00:00.000Z', amount: 12.5, paymentMethod: 'bank', categoryName: 'Reconciliation bank expense',
          categoryId: 'reconcile-browser-category',
        });
      } finally {
        await deleteApp(app);
      }
      await owner.goto('/banking/new');
      await owner.getByLabel('Account name').fill('Release Bank');
      await owner.getByLabel('Opening balance (₹)').fill('1000');
      await owner.getByRole('button', { name: 'Save account' }).click();
      await owner.getByRole('link', { name: 'Reconcile Release Bank' }).click();
      const bankFile = [
        'Date,Transaction ID,Description,Debit,Credit',
        `${day},${invoiceNumber},Invoice collection,,236`,
        `${day},BANK-FEE-1,Bank fee,12.50,`,
        `${day},BANK-UNKNOWN-1,Unmatched debit,10,`,
      ].join('\n');
      const importCsv = async () => {
        await owner.getByLabel('Statement CSV').setInputFiles({ name: 'statement.csv', mimeType: 'text/csv', buffer: Buffer.from(bankFile) });
        await owner.getByLabel('Statement opening balance').fill('1000');
        await owner.getByLabel('Statement closing balance').fill('1213.50');
        await owner.getByRole('button', { name: 'Import Statement' }).click();
      };
      await importCsv();
      await expect(owner.getByText('Bank statement imported.', { exact: true })).toBeVisible();
      await importCsv();
      await expect(owner.getByText('This statement was already imported.', { exact: true })).toBeVisible();
      await expect(owner.getByText('0 matched · 3 unmatched', { exact: true })).toBeVisible();
      await row(owner, invoiceNumber).getByRole('button', { name: 'Match Transaction' }).click();
      await row(owner, invoiceNumber).getByRole('button', { name: /Confirm exact match/ }).click();
      await expect(owner.getByText('1 matched · 2 unmatched', { exact: true })).toBeVisible();
      const fee = row(owner, 'BANK-FEE-1');
      await fee.getByRole('button', { name: 'Match Transaction' }).click();
      const expense = fee.getByRole('option', { name: /Reconciliation bank expense/ });
      await fee.getByLabel('Recorded movement').selectOption(await expense.getAttribute('value'));
      await fee.getByRole('button', { name: 'Confirm manual match' }).click();
      await expect(owner.getByText('2 matched · 1 unmatched', { exact: true })).toBeVisible();
      await owner.reload();
      await expect(owner.getByText('2 matched · 1 unmatched', { exact: true })).toBeVisible();
      await expect(row(owner, 'BANK-UNKNOWN-1').getByText('Unmatched', { exact: true })).toBeVisible();
      await expect(owner.getByText('₹1,223.50', { exact: true })).toBeVisible();
      await expect(owner.getByText('Difference', { exact: true }).locator('xpath=following-sibling::dd[1]')).toHaveText('-₹10.00');
      const download = owner.waitForEvent('download');
      await owner.getByRole('button', { name: 'Download CSV Report' }).click();
      const csv = await readFile(await (await download).path(), 'utf8');
      expect(csv).toContain('BANK-UNKNOWN-1');
      expect(csv).toContain('Reconciled balance,1223.5');
    });

    await test.step('Owner attaches and downloads a private receipt after reload, then removes it', async () => {
      await owner.goto('/expenses');
      const expense = row(owner, 'Reconciliation bank expense');
      const attach = expense.getByLabel('Attach receipt', { exact: true });
      await attach.setInputFiles({ name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('Not a PDF') });
      await expect(expense.getByRole('alert')).toContainText('Choose a valid PDF, JPEG, or PNG receipt.');
      await expect(expense.getByRole('button', { name: 'Download receipt' })).toHaveCount(0);
      const receipt = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
      await attach.setInputFiles({ name: 'bank-fee-receipt.pdf', mimeType: 'application/pdf', buffer: receipt });
      const downloadReceipt = expense.getByRole('button', { name: 'Download receipt', exact: true });
      await expect(downloadReceipt).toBeVisible();
      await owner.reload();
      await expect(expense.getByText('bank-fee-receipt.pdf', { exact: true })).toBeVisible();
      const downloadPromise = owner.waitForEvent('download');
      await downloadReceipt.click();
      const downloaded = await downloadPromise;
      expect(downloaded.suggestedFilename()).toBe('bank-fee-receipt.pdf');
      expect(await readFile(await downloaded.path())).toEqual(receipt);
      owner.once('dialog', dialog => dialog.accept());
      await expense.getByRole('button', { name: 'Remove receipt', exact: true }).click();
      await expect(attach).toBeVisible();
      await owner.reload();
      await expect(attach).toBeVisible();
      await expect(downloadReceipt).toHaveCount(0);
    });

    await test.step('Owner creates and runs recurring invoices and expenses once per period', async () => {
      const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      const feedback = owner.getByRole('status').filter({ hasText: /Generated 1 record|No periods are due|Recurring schedule/ });
      const create = async (label, templateType, optionLabel) => {
        await owner.getByLabel('Schedule name').fill(label);
        await owner.getByLabel(templateType).selectOption({ label: optionLabel });
        await owner.getByLabel('Start date').fill(today);
        await owner.getByRole('button', { name: 'Create Schedule' }).click();
        const schedule = owner.getByRole('listitem').filter({ hasText: label });
        await expect(schedule).toBeVisible();
        return schedule;
      };
      await owner.goto('/sales');
      await owner.getByRole('link', { name: 'Recurring Invoices' }).click();
      const invoiceSchedule = await create('Recurring browser invoice', 'Invoice template', `${secondInvoiceNumber} · ${customer}`);
      await invoiceSchedule.getByRole('button', { name: 'Run Due Now' }).click();
      await expect(feedback).toHaveText('Generated 1 record.');
      await expect(invoiceSchedule.getByRole('link', { name: /^R-/ })).toBeVisible();
      await invoiceSchedule.getByRole('button', { name: 'Run Due Now' }).click();
      await expect(feedback).toHaveText('No periods are due.');
      await owner.reload();
      await expect(invoiceSchedule.getByRole('link', { name: /^R-/ })).toHaveCount(1);
      owner.once('dialog', dialog => dialog.accept());
      await invoiceSchedule.getByRole('button', { name: 'Cancel Schedule' }).click();
      await expect(invoiceSchedule.getByText(/^cancelled · monthly/)).toBeVisible();
      await expect(invoiceSchedule.getByRole('button', { name: 'Run Due Now' })).toHaveCount(0);

      await owner.goto('/expenses');
      await owner.getByRole('link', { name: 'Recurring Expenses' }).click();
      const expenseSchedule = await create('Recurring browser expense', 'Expense template', 'Reconciliation bank expense · 2026-12-01 · ₹12.5');
      await expenseSchedule.getByRole('button', { name: 'Run Due Now' }).click();
      await expect(feedback).toHaveText('Generated 1 record.');
      await expect(expenseSchedule.getByText(`Last generated · ${today}`)).toBeVisible();
      await expenseSchedule.getByRole('button', { name: 'Run Due Now' }).click();
      await expect(feedback).toHaveText('No periods are due.');
      await owner.getByRole('link', { name: 'Back to Expenses' }).click();
      await expect(row(owner, 'Reconciliation bank expense')).toHaveCount(2);
      await owner.goto('/inventory');
      await expect(stockCell(owner, 6)).toBeVisible();
    });

    await test.step('Staff submits a bill and expense and the owner reviews them with a persistent audit history', async () => {
      const app = initializeApp({ projectId: 'demo-udyammitra-release' }, 'core-release-approval-fixture');
      try {
        const { uid } = await getAuth(app).getUserByEmail(staffEmail);
        const db = getFirestore(app);
        const business = (await db.collection('users').doc(uid).get()).get('currentBusinessId');
        await db.collection('businesses').doc(business).collection('members').doc(uid).update({
          'permissions.purchases': 'edit', 'permissions.expenses': 'edit',
        });
      } finally {
        await deleteApp(app);
      }
      await owner.goto('/purchases');
      await owner.getByRole('link', { name: 'Approvals' }).click();
      await owner.getByRole('button', { name: 'Require owner approval', exact: true }).click();
      await expect(owner.getByText('Posting policy saved.', { exact: true })).toBeVisible();

      await staff.goto('/purchases/new');
      await field(staff, 'partyId').selectOption({ label: supplier });
      await field(staff, 'number').fill('RELEASE-APPROVAL-01');
      await field(staff, 'items.0.itemId').selectOption({ label: item });
      await staff.getByRole('button', { name: 'Save Purchase Bill', exact: true }).click();
      await expect(staff.getByRole('alert').filter({ hasText: 'Owner approval is required.' })).toBeVisible();
      await staff.getByRole('button', { name: 'Request approval', exact: true }).click();
      await expect(staff).toHaveURL(/\/approvals$/);
      const staffBill = staff.getByRole('article', { name: 'Purchase bill RELEASE-APPROVAL-01' });
      await expect(staffBill.getByText('pending', { exact: true })).toBeVisible();
      await expect(staffBill.getByRole('button', { name: 'Approve and post' })).toHaveCount(0);

      await staff.goto('/expenses');
      await staff.getByRole('button', { name: 'Add Expense', exact: true }).click();
      await field(staff, 'categoryId').selectOption({ label: 'Reconciliation bank expense' });
      await field(staff, 'amount').fill('42.50');
      await field(staff, 'notes').fill('Duplicate staff expense');
      await staff.getByRole('button', { name: 'Request approval', exact: true }).click();
      await expect(staff.getByRole('button', { name: 'Save Expense' })).toHaveCount(0);

      await staff.goto('/dashboard');
      await expect(staff.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
      await expect(staff.getByRole('link', { name: /Pending approvals/ })).toHaveCount(0);
      await owner.goto('/dashboard');
      const queue = owner.getByRole('link', { name: /Pending approvals/ });
      await expect(queue).toContainText('2');
      await queue.click();
      await expect(owner.getByRole('button', { name: 'Approve and post' })).toHaveCount(2);
      await owner.getByRole('button', { name: 'Requests', exact: true }).click();
      await owner.getByRole('button', { name: 'Refresh' }).click();
      const ownerBill = owner.getByRole('article', { name: 'Purchase bill RELEASE-APPROVAL-01' });
      await ownerBill.getByRole('button', { name: 'Approve and post' }).click();
      await expect(ownerBill.getByRole('link', { name: 'View posted bill' })).toBeVisible();
      const ownerExpense = owner.getByRole('article', { name: 'Reconciliation bank expense' });
      await ownerExpense.getByLabel('Decision note (required to reject)').fill('Previously submitted');
      await ownerExpense.getByRole('button', { name: 'Reject', exact: true }).click();
      await expect(ownerExpense.getByText('rejected', { exact: true })).toBeVisible();

      await owner.reload();
      await owner.getByRole('button', { name: 'Business audit history' }).click();
      const denied = owner.getByRole('article').filter({ hasText: 'Owner approval is required.' });
      await expect(denied.getByText('denied', { exact: true })).toBeVisible();
      await expect(denied.locator('time')).toHaveAttribute('datetime', /T/);
      await expect(owner.getByRole('heading', { name: 'Approved request', exact: true })).toBeVisible();
      await expect(owner.getByRole('heading', { name: 'Rejected request', exact: true })).toBeVisible();
      await staff.goto('/approvals');
      await expect(staffBill.getByText('approved', { exact: true })).toBeVisible();
      await expect(staff.getByText('Previously submitted', { exact: true })).toBeVisible();
      await expect(staff.getByRole('button', { name: 'Business audit history' })).toHaveCount(0);
      await owner.goto('/expenses');
      await expect(row(owner, 'Duplicate staff expense')).toHaveCount(0);
      await owner.goto('/inventory');
      await expect(stockCell(owner, 7)).toBeVisible();
    });

    await test.step('Owner checks scheduled reminders and staff sees permitted alerts after reload', async () => {
      const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      const app = initializeApp({ projectId: 'demo-udyammitra-release' }, 'core-release-reminder-fixture');
      try {
        const { uid } = await getAuth(app).getUserByEmail(staffEmail);
        const db = getFirestore(app);
        const id = (await db.collection('users').doc(uid).get()).get('currentBusinessId');
        const workspace = db.collection('businesses').doc(id);
        const invoice = (await workspace.collection('transactions').where('number', '==', secondInvoiceNumber).get()).docs[0];
        const product = (await workspace.collection('items').where('name', '==', item).get()).docs[0];
        const batch = db.batch();
        batch.update(invoice.ref, { dueDate: `${today}T00:00:00.000Z` });
        batch.update(product.ref, { lowStockAlertLimit: 7 });
        batch.update(workspace.collection('members').doc(uid), { 'permissions.inventory': 'none' });
        await batch.commit();
      } finally {
        await deleteApp(app);
      }

      await owner.getByRole('button', { name: /^Notifications/ }).click();
      await owner.getByRole('link', { name: 'Scheduled reminders', exact: true }).click();
      await owner.getByLabel('Invoice due and overdue').check();
      await owner.getByLabel('Low stock').check();
      await owner.getByRole('button', { name: 'Save settings', exact: true }).click();
      await expect(owner.getByText('Reminder settings saved.', { exact: true })).toBeVisible();
      const checkNow = owner.getByRole('button', { name: 'Check now', exact: true });
      await checkNow.click();
      const invoiceAlert = owner.getByRole('link', { name: `Due today · Invoice ${secondInvoiceNumber}`, exact: true });
      const stockAlert = owner.getByRole('link', { name: `Low stock · ${item}`, exact: true });
      await expect(invoiceAlert).toBeVisible();
      await expect(stockAlert).toBeVisible();
      await checkNow.click();
      await expect(owner.getByText('0 new reminders delivered.', { exact: true })).toBeVisible();
      await owner.reload();
      await expect(invoiceAlert).toHaveCount(1);
      await expect(stockAlert).toHaveCount(1);
      const delivery = owner.getByRole('region', { name: 'Delivery history' });
      await expect(delivery.getByText(/completed/i)).toHaveCount(2);

      await staff.goto('/reminders');
      await expect(staff.getByRole('link', { name: `Due today · Invoice ${secondInvoiceNumber}`, exact: true })).toBeVisible();
      await expect(staff.getByRole('link', { name: `Low stock · ${item}`, exact: true })).toHaveCount(0);
      await expect(staff.getByRole('button', { name: 'Check now' })).toHaveCount(0);
      await expect(staff.getByRole('heading', { name: 'Delivery history' })).toHaveCount(0);
    });

    await test.step('Owner downloads a scheduled workbook and restores a backup into a separate workspace', async () => {
      await owner.goto('/reports');
      await owner.getByRole('link', { name: 'Scheduled exports', exact: true }).click();
      await owner.getByLabel('Enable monthly exports').check();
      await owner.getByRole('button', { name: 'Save export schedule' }).click();
      await expect(owner.getByText('Export schedule saved.', { exact: true })).toBeVisible();
      const generate = owner.getByRole('button', { name: 'Generate due workbook' });
      await generate.click();
      await expect(owner.getByText(/Workbook generated for/)).toBeVisible();
      const workbookButton = owner.getByRole('button', { name: /^Download \d{4}-\d{2} XLSX$/ });
      await expect(workbookButton).toHaveCount(1);
      const workbookPromise = owner.waitForEvent('download');
      await workbookButton.click();
      const workbook = await workbookPromise;
      expect(workbook.suggestedFilename()).toMatch(/^accountant-\d{4}-\d{2}\.xlsx$/);
      const contents = await readFile(await workbook.path());
      expect(contents.subarray(0, 2).toString()).toBe('PK');

      const vault = owner.getByRole('region', { name: 'Recovery points' });
      await vault.getByRole('button', { name: 'Create recovery point' }).click();
      await expect(vault.getByText(/Backup complete/)).toBeVisible();
      const encrypted = owner.waitForEvent('download');
      await vault.getByRole('button', { name: 'Download encrypted copy' }).click();
      const copy = await encrypted;
      const bytes = await readFile(await copy.path());
      expect(bytes.toString().startsWith('UM2.')).toBeTruthy();
      expect(bytes.toString()).not.toContain('Release Test Traders');
      await vault.getByLabel('Encrypted recovery file').setInputFiles({ name: copy.suggestedFilename(), mimeType: 'application/octet-stream', buffer: bytes });
      await vault.getByRole('button', { name: 'Verify and import' }).click();
      await expect(vault.getByText(/Encrypted file verified/)).toBeVisible();
      await expect(vault.getByRole('button', { name: 'Restore copy' })).toHaveCount(2);
      await vault.getByRole('button', { name: 'Enable daily backups' }).click();
      await expect(vault.getByRole('button', { name: 'Disable daily backups' })).toBeEnabled();
      await vault.getByRole('button', { name: 'Disable daily backups' }).click();
      await expect(vault.getByRole('button', { name: 'Enable daily backups' })).toBeEnabled();

      const backupPromise = owner.waitForEvent('download');
      await owner.getByRole('button', { name: 'Download workspace backup' }).click();
      const backup = await backupPromise;
      const file = await readFile(await backup.path());
      expect(JSON.parse(file).format).toBe('udyammitra-backup-v1');
      await owner.getByLabel('UdyamMitra backup file').setInputFiles({ name: backup.suggestedFilename(), mimeType: 'application/json', buffer: file });
      await owner.getByRole('button', { name: 'Restore as new workspace' }).click();
      await expect(owner).toHaveURL(/\/dashboard$/);
      await owner.goto('/inventory');
      await expect(stockCell(owner, 7)).toBeVisible();
      await owner.goto('/sales');
      await expect(row(owner, secondInvoiceNumber)).toBeVisible();
      await owner.goto('/settings');
      await expect(owner.getByText('Release Test Traders (restored)', { exact: true }).first()).toBeVisible();
      await expect(owner.getByText('Release Test Traders', { exact: true }).first()).toBeVisible();
    });

    await test.step('Owner reviews GSTR-2B, checks filing dates and prepares GST portal documents', async () => {
      const recipientGstin = '27AAAAA0000A1Z2';
      const buyerGstin = '29BBBBB0000B1ZP';
      const vendorGstin = '07CCCCC0000C1ZM';
      const app = initializeApp({ projectId: 'demo-udyammitra-release' }, 'core-release-gst-fixture');
      let purchase;
      try {
        const { uid } = await getAuth(app).getUserByEmail(ownerEmail);
        const db = getFirestore(app);
        const id = (await db.collection('users').doc(uid).get()).get('currentBusinessId');
        const workspace = db.collection('businesses').doc(id);
        const customerDoc = (await workspace.collection('parties').where('name', '==', customer).get()).docs[0];
        const vendorDoc = (await workspace.collection('parties').where('name', '==', supplier).get()).docs[0];
        purchase = (await workspace.collection('transactions').where('number', '==', billNumber).get()).docs[0].data();
        const batch = db.batch();
        batch.update(workspace, { gstin: recipientGstin });
        batch.update(customerDoc.ref, { gstin: buyerGstin });
        batch.update(vendorDoc.ref, { gstin: vendorGstin });
        await batch.commit();
      } finally {
        await deleteApp(app);
      }
      await owner.goto('/reports');
      await owner.getByRole('link', { name: 'GST workspace' }).click();
      const day = purchase.date.slice(0, 10);
      const selectedMonth = day.slice(0, 7);
      await owner.getByLabel('Return month').fill(selectedMonth);
      await expect(owner.getByText('GSTR-3B', { exact: true })).toBeVisible();
      const statement = { data: { gstin: recipientGstin, rtnprd: selectedMonth.slice(5) + selectedMonth.slice(0, 4),
        docdata: { b2b: [{ ctin: vendorGstin, inv: [{ inum: billNumber, dt: day.split('-').reverse().join('-'),
          txval: purchase.subTotal - purchase.discountTotal, igst: purchase.taxAmountTotal, itcavl: 'Y', rev: 'N' }] }] } } };
      await owner.getByLabel('GSTR-2B JSON file').setInputFiles({ name: 'gstr2b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(statement)) });
      await owner.getByRole('button', { name: 'Compare purchase bills' }).click();
      await expect(row(owner, billNumber).getByText('Matched amounts', { exact: true })).toBeVisible();

      await owner.goto('/sales');
      await row(owner, secondInvoiceNumber).getByTitle('View details').click();
      await owner.getByRole('link', { name: 'GST documents' }).click();
      async function prepare(road) {
        await owner.getByLabel('Dispatch street').fill('10 Main Road');
        await owner.getByLabel('Dispatch city').fill('Pune');
        await owner.getByLabel('Dispatch PIN code').fill('411001');
        await owner.getByLabel('Destination street').fill('22 Market Road');
        await owner.getByLabel('Destination city').fill('Bengaluru');
        await owner.getByLabel('Destination PIN code').fill('560001');
        await owner.getByLabel('Place of supply').selectOption('29');
        await owner.getByLabel('HSN/SAC for line 1').fill('847130');
        await owner.getByLabel('Unit for line 1').selectOption('PCS');
        if (road) {
          await owner.getByLabel('Vehicle number').fill('MH12AB1234');
          await owner.getByLabel('Road distance (km)').fill('800');
        }
        await owner.getByLabel('I confirmed the regular domestic B2B sale details.').check();
        await owner.getByRole('button', { name: 'Prepare GST payload' }).click();
        await expect(owner.getByText('GST payload prepared.', { exact: true })).toBeVisible();
      }
      await prepare(false);
      const download = owner.waitForEvent('download');
      await owner.getByRole('button', { name: 'Download request JSON' }).click();
      const payload = JSON.parse(await readFile(await (await download).path(), 'utf8'));
      expect(payload.DocDtls.No).toBe(secondInvoiceNumber);
      await owner.getByLabel('Portal rejection reason').fill('Check dispatch PIN');
      await owner.getByRole('button', { name: 'Record rejection' }).click();
      await expect(owner.getByText('Portal rejection · Check dispatch PIN', { exact: true })).toBeVisible();
      await prepare(false);
      const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      await owner.getByLabel('Invoice Reference Number').fill('a'.repeat(64));
      await owner.getByLabel('Acknowledgement number').fill('123456789012345');
      await owner.getByLabel('Portal issue date').fill(today);
      await owner.getByRole('button', { name: 'Record official reference' }).click();
      await expect(owner.getByText(/Acknowledgement 123456789012345/)).toBeVisible();
      await owner.reload();
      await expect(owner.getByText(/Acknowledgement 123456789012345/)).toBeVisible();

      await owner.getByRole('button', { name: 'E-way bill', exact: true }).click();
      await prepare(true);
      await owner.getByLabel('E-way bill number').fill('987654321012');
      await owner.getByLabel('Portal issue date').fill(today);
      await owner.getByRole('button', { name: 'Record official reference' }).click();
      await expect(owner.getByText(/Official reference recorded · 987654321012/)).toBeVisible();
    });

    await test.step('Owner moves and invoices an exact batch by barcode and round-trips its catalog workbook', async () => {
      const barcode = '0012345678905';
      const name = 'Release Tube';
      const stockRow = page => row(page, 'Release Tube · Blue · Batch LOT-01');
      const lotStock = (page, quantity) =>
        stockRow(page).getByRole('cell', { name: new RegExp(`^${String(quantity).split('').join('\\s*')}\\s+PCS`) });
      await owner.goto('/inventory');
      await owner.getByRole('button', { name: 'Add Item', exact: true }).click();
      await field(owner, 'name').fill(name);
      await owner.getByLabel('Barcode', { exact: true }).fill(barcode);
      await owner.getByLabel('Variant', { exact: true }).fill('Blue');
      await owner.getByLabel('Batch number', { exact: true }).fill('LOT-01');
      await owner.getByLabel('Batch expiry', { exact: true }).fill('2099-12-31');
      await owner.getByLabel('Alternate unit', { exact: true }).fill('BOX');
      await owner.getByLabel('Base units per alternate', { exact: true }).fill('12');
      await field(owner, 'purchasePrice').fill('5');
      await field(owner, 'openingStock').fill('24');
      await owner.getByRole('button', { name: 'Save Item', exact: true }).click();
      await expect(owner).toHaveURL(/\/inventory$/);
      await expect(lotStock(owner, 24)).toBeVisible();
      await stockRow(owner).getByTitle('Restock', { exact: true }).click();
      await owner.getByText('Convert BOX', { exact: true }).click();
      await owner.getByLabel('BOX quantity', { exact: true }).fill('1');
      await owner.getByRole('button', { name: 'Use base quantity', exact: true }).click();
      await owner.getByRole('button', { name: 'Confirm', exact: true }).click();
      await expect(lotStock(owner, 36)).toBeVisible();

      await owner.goto('/sales/new');
      await field(owner, 'partyId').selectOption({ label: `${customer} (29BBBBB0000B1ZP)` });
      await field(owner, 'number').fill('RELEASE-LOT-01');
      await owner.getByLabel('Scan or enter barcode').fill(barcode);
      await owner.getByLabel('Scan or enter barcode').press('Enter');
      await expect(field(owner, 'items.0.rate')).toHaveValue('6');
      await owner.getByText('Convert BOX', { exact: true }).click();
      await owner.getByLabel('BOX quantity', { exact: true }).fill('1');
      await owner.getByRole('button', { name: 'Use base quantity', exact: true }).click();
      await expect(field(owner, 'items.0.quantity')).toHaveValue('12');
      await owner.getByLabel('On credit', { exact: true }).check();
      await owner.getByRole('button', { name: 'Save Invoice', exact: true }).click();
      await expect(owner.getByText('Release Tube · Blue · Batch LOT-01', { exact: true })).toBeVisible();
      await expect(owner.getByText('12 PCS', { exact: true })).toBeVisible();

      await owner.goto('/inventory');
      await owner.getByPlaceholder('Search by item, variant, batch, or barcode').fill(barcode);
      await expect(lotStock(owner, 24)).toBeVisible();
      const workbookPromise = owner.waitForEvent('download');
      await owner.getByRole('button', { name: 'Export catalog XLSX', exact: true }).click();
      const workbook = await workbookPromise;
      const bytes = await readFile(await workbook.path());
      await owner.goto('/settings');
      await owner.getByRole('button').filter({ has: owner.getByText('Release Test Traders', { exact: true }) }).click();
      await expect(owner.getByRole('button').filter({ has: owner.getByText('Release Test Traders', { exact: true }) })).toHaveAttribute('aria-pressed', 'true');
      await owner.goto('/inventory/import');
      await owner.locator('input[type="file"]').setInputFiles({ name: 'catalog.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: bytes });
      await expect(stockRow(owner).getByText(barcode, { exact: true })).toBeVisible();
      await expect(stockRow(owner).getByText('1 BOX = 12 PCS', { exact: true })).toBeVisible();
      await owner.getByRole('button', { name: 'Import 1 Items', exact: true }).click();
      await expect(stockRow(owner).getByText('Saved', { exact: true })).toBeVisible();
      await owner.goto('/inventory');
      await expect(lotStock(owner, 24)).toBeVisible();
    });

    await test.step('Owner can page through parties and search the full list from a later page', async () => {
      const app = initializeApp({ projectId: 'demo-udyammitra-release' }, 'core-release-party-pages');
      try {
        const { uid } = await getAuth(app).getUserByEmail(ownerEmail);
        const db = getFirestore(app);
        const id = (await db.collection('users').doc(uid).get()).get('currentBusinessId');
        const parties = db.collection('businesses').doc(id).collection('parties');
        const batch = db.batch();
        for (let index = 0; index < 51; index++) {
          batch.set(parties.doc('page-' + index), {
            type: 'customer', name: 'Page fixture ' + index, currentBalance: 0, phone: '',
          });
        }
        await batch.commit();
        await owner.goto('/parties');
        const pages = owner.getByRole('navigation', { name: 'Table pages' });
        await expect(owner.locator('tbody tr')).toHaveCount(50);
        await pages.getByRole('button', { name: 'Next' }).click();
        await expect(pages.getByRole('button', { name: 'Previous' })).toBeEnabled();
        const search = owner.getByPlaceholder('Search by name or phone...');
        await search.fill('Page fixture 37');
        await expect(owner.locator('tbody tr')).toHaveCount(1);
        await expect(owner.locator('tbody')).toContainText('Page fixture 37');
        await search.clear();
        await expect(pages.getByRole('button', { name: 'Previous' })).toBeDisabled();
        const ledger = db.collection('businesses').doc(id).collection('transactions');
        const seed = db.batch();
        for (let i = 0; i < 51; i++) {
          seed.set(ledger.doc('paging-' + String(i).padStart(2, '0')), {
            type: 'sale_invoice', status: 'unpaid', date: '2099-12-01', partyName: 'Cursor fixture',
            number: 'PAGE-' + i, amountPaid: 0, grandTotal: 10, items: [],
          });
        }
        // Simulate pre-index invoices in a workspace that was already opened.
        seed.delete(db.collection('businesses').doc(id).collection('_salesTotals').doc('progress'));
        await seed.commit();
        await owner.goto('/sales');
        const nav = owner.getByRole('navigation', { name: 'Invoice pages' });
        await expect(owner.locator('tbody tr')).toHaveCount(50);
        await nav.getByRole('button', { name: 'Next' }).click();
        await expect(row(owner, 'PAGE-0')).toBeVisible();
        await nav.getByRole('button', { name: 'Previous' }).click();
        await expect(row(owner, 'PAGE-50')).toBeVisible();
        await owner.getByPlaceholder('Search by Invoice # or Customer Name...').fill('page-0');
        await expect(row(owner, 'PAGE-0')).toBeVisible();
        await expect(owner.locator('tbody tr')).toHaveCount(1);
        await expect(owner.getByText('Total Received', { exact: true })).toBeVisible();
        await owner.getByLabel('Exact number').check();
        await owner.getByPlaceholder('Enter full invoice number').fill('page-1');
        await expect(row(owner, 'PAGE-1')).toBeVisible();
        await expect(owner.locator('tbody tr')).toHaveCount(1);
        await owner.getByLabel('Exact number').uncheck();
        await owner.getByPlaceholder('Search by Invoice # or Customer Name...').fill('URSOR fixt');
        await expect(owner.locator('tbody tr')).toHaveCount(50);
        await nav.getByRole('button', { name: 'Next' }).click();
        await expect(owner.locator('tbody tr')).toHaveCount(1);
        await expect(row(owner, 'PAGE-0')).toBeVisible();
        const bills = db.batch();
        for (let i = 0; i < 51; i++) {
          bills.set(ledger.doc('bill-' + String(i).padStart(2, '0')), {
            type: 'purchase_invoice', number: 'BATCH-' + i, date: '2099-01-01', status: 'unpaid',
            partyId: 'test-vendor', partyName: 'Batch Supplier', items: [], grandTotal: 10, amountPaid: 0,
          });
        }
        bills.delete(db.collection('businesses').doc(id).collection('_purchaseTotals').doc('progress'));
        await bills.commit();
        await owner.goto('/purchases');
        await expect(owner.locator('tbody tr')).toHaveCount(50);
        const billPages = owner.getByRole('navigation', { name: 'Bill pages' });
        await billPages.getByRole('button', { name: 'Next' }).click();
        await expect(row(owner, 'BATCH-0')).toBeVisible();
        await owner.getByLabel('Exact number').check();
        await owner.getByPlaceholder('Enter full bill number').fill('batch-1');
        await expect(row(owner, 'BATCH-1')).toBeVisible();
        await expect(owner.locator('tbody tr')).toHaveCount(1);
        await owner.getByLabel('Exact number').uncheck();
        await owner.getByPlaceholder('Search bill number or supplier').fill('ATCH supp');
        await expect(owner.locator('tbody tr')).toHaveCount(50);
        await billPages.getByRole('button', { name: 'Next' }).click();
        await expect(owner.locator('tbody tr')).toHaveCount(1);
        await owner.getByRole('link', { name: 'View bill BATCH-0', exact: true }).click();
        await field(owner, 'amount').fill('4');
        await owner.getByRole('button', { name: 'Record supplier payment' }).click();
        await expect(owner.getByText('Payment recorded.')).toBeVisible();
        await owner.reload();
        await expect(owner.getByText('₹6.00', { exact: true })).toBeVisible();
      } finally {
        await deleteApp(app);
      }
    });
    await test.step('Insights wait for consent and share the displayed totals only', async () => {
      const requests = [];
      await owner.route('**/api/ai/financial-intelligence', async route => {
        requests.push(route.request().postDataJSON());
        await route.fulfill({ json: { insights: { summary: 'Test commentary', recommendations: [], observations: [] } } });
      });
      await owner.goto('/tools/ai-insights');
      const send = owner.getByRole('button', { name: 'Send totals to NVIDIA for analysis' });
      await expect(send).toBeVisible();
      expect(requests).toHaveLength(0);
      await send.click();
      await expect(owner.getByText('Test commentary')).toBeVisible();
      expect(requests).toHaveLength(1);
      expect(requests[0].consent).toBe(true);
      expect(Object.keys(requests[0].totals).sort()).toEqual(['documents', 'month', 'netPurchasesINR', 'netSalesINR', 'purchaseDocuments']);
    });
    await test.step('Warehouse defaults update locally and survive reload', async () => {
      await owner.goto('/inventory');
      await owner.getByRole('button', { name: 'Godowns', exact: true }).click();
      for (const name of ['North Warehouse', 'South Warehouse']) {
        await owner.getByRole('button', { name: 'Add Godown' }).click();
        await field(owner, 'name').fill(name);
        if (!await field(owner, 'isDefault').isChecked()) await field(owner, 'isDefault').locator('..').click();
        await owner.getByRole('button', { name: 'Save Godown' }).click();
        await expect(owner.getByLabel('Delete godown ' + name)).toBeDisabled();
      }
      await expect(owner.getByLabel('Delete godown North Warehouse')).toBeEnabled();
      await owner.getByLabel('Edit godown North Warehouse').click();
      await field(owner, 'isDefault').locator('..').click();
      await owner.getByRole('button', { name: 'Save Godown' }).click();
      await expect(owner.getByLabel('Delete godown North Warehouse')).toBeDisabled();
      await owner.reload();
      await owner.getByRole('button', { name: 'Godowns', exact: true }).click();
      await expect(owner.getByLabel('Delete godown North Warehouse')).toBeDisabled();
      await expect(owner.getByLabel('Delete godown South Warehouse')).toBeEnabled();
    });
  } finally {
    await staffContext.close();
  }
});
