import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { PDFParse } from 'pdf-parse';

const aliases = registerHooks({
  resolve(name, context, nextResolve) {
    return nextResolve(name.startsWith('@/') ? new URL(`../${name.slice(2)}.ts`, import.meta.url).href : name, context);
  },
});
const { generateInvoicePDF } = await import('../lib/pdf/generateInvoice.ts');
const { invoicePresentation, invoiceFilename } = await import('../lib/sales/invoicePresentation.ts');
const { shareInvoiceFile } = await import('../lib/sales/shareInvoice.ts');
aliases.deregister();

const invoice = {
  id: 'test', number: 'INV#165', date: '2026-12-02T00:00:00.000Z', dueDate: '2026-12-07T00:00:00.000Z',
  type: 'sale_invoice', partyName: 'QA Buyer', partyId: 'buyer', customerAddress: 'Snapshot address',
  status: 'partially_paid', amountPaid: 25.05, subTotal: 100, discountTotal: 10, taxAmountTotal: 16.20, grandTotal: 106.20,
  items: [{ name: 'Supply', quantity: 2, rate: 50, discount: 10, totalAmount: 106.20 }],
};
const business = { name: 'A & B Supply', gstin: '27AAAAA0000A1Z5', address: '10 Example Street', upiId: 'invoice.test@example' };

test('invoice payment presentation binds an encoded test UPI ID and exact remaining amount', () => {
  const view = invoicePresentation(invoice, business, { billingAddress: 'Current address' });
  const payment = new URL(view.payUrl);
  assert.equal(payment.protocol, 'upi:');
  assert.equal(payment.hostname, 'pay');
  assert.deepEqual(Object.fromEntries(payment.searchParams), {
    pa: 'invoice.test@example', pn: 'A & B Supply', am: '81.15', cu: 'INR', tn: 'Invoice INV#165',
  });
  assert.equal(view.buyerAddress, 'Snapshot address');
  assert.equal(view.dueDate, '07 Dec 2026');
  assert.equal(invoiceFilename({ number: '../INV:165', partyName: 'QA Buyer' }), '_INV_165_QA_Buyer.pdf');
});

test('missing or invalid UPI IDs and invoices with no safe payable amount have no QR payload', () => {
  for (const upiId of ['', ' https://example.test ', 'no-handle']) {
    assert.equal(invoicePresentation(invoice, { ...business, upiId }).payUrl, null);
  }
  for (const status of ['draft', 'paid', 'cancelled']) {
    assert.equal(invoicePresentation({ ...invoice, status }, business).payUrl, null);
  }
  assert.equal(invoicePresentation({ ...invoice, amountPaid: undefined }, business).due, null);
  assert.equal(invoicePresentation({ ...invoice, status: 'paid', amountPaid: undefined }, business).due, 0);
});

test('share passes the exact PDF to a supported browser and downloads it only on fallback', async () => {
  const file = new File(['synthetic'], 'invoice.pdf', {type:'application/pdf'});
  const downloads = [];
  const download = value => downloads.push(value);
  assert.equal(await shareInvoiceFile(file, 'Invoice', {
    canShare: () => true, share: async data => assert.equal(data.files[0], file),
  }, download), 'shared');
  assert.equal(await shareInvoiceFile(file, 'Invoice', {
    canShare: () => true, share: async () => { throw new DOMException('Cancelled', 'AbortError'); },
  }, download), 'cancelled');
  assert.deepEqual(downloads, []);
  assert.equal(await shareInvoiceFile(file, 'Invoice', {}, download), 'downloaded');
  assert.equal(await shareInvoiceFile(file, 'Invoice', {
    canShare: () => true, share: async () => { throw new DOMException('Blocked', 'NotAllowedError'); },
  }, download), 'downloaded');
  assert.deepEqual(downloads, [file, file]);
});

async function readPdf(document, profile) {
  const blob = await generateInvoicePDF(document, profile, 'blob');
  assert.equal(blob.type, 'application/pdf');
  const parser = new PDFParse({ data: new Uint8Array(await blob.arrayBuffer()) });
  try { return await parser.getText(); } finally { await parser.destroy(); }
}

test('generated PDFs preserve branding and stored totals without fabricated payment details', async () => {
  const plain = await readPdf(invoice, { ...business, upiId: '' });
  for (const value of ['A & B Supply', '27AAAAA0000A1Z5', 'Snapshot address', 'Rs. 106.20', 'Rs. 25.05', 'Rs. 81.15', 'UPI payment is unavailable.']) {
    assert.ok(plain.text.includes(value), value);
  }
  assert.doesNotMatch(plain.text, /udyammitra@upi|123456789|tagline space|your street address/i);
  const configured = await readPdf(invoice, business);
  assert.ok(configured.text.includes('Scan to pay'));
  assert.ok(configured.text.includes(business.upiId));
});

test('multi-page PDFs preserve final rows, totals and page numbers', async () => {
  const report = await readPdf({
    ...invoice, items: Array.from({length:65}, (_, index) => ({...invoice.items[0], name: `Line ${index+1}`})),
  }, business);
  assert.ok(report.total >= 3);
  assert.match(report.text, /Line 65/);
  assert.match(report.text, /Balance due/);
  assert.ok(report.text.includes(`${report.total} / ${report.total}`));
});
