import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const hooks = registerHooks({
  resolve(name, context, nextResolve) {
    return nextResolve(name.startsWith('@/') ? new URL(`../${name.slice(2)}.ts`, import.meta.url).href : name, context);
  },
});
const { clinicDate, clinicDoctorPayouts, clinicExpiry, clinicFinance, clinicGstSummary } = await import('../lib/clinic/finance.ts');
hooks.deregister();

const date = '2026-12-03';
const service = { type: 'service', quantity: 1, taxRate: 5, taxAmount: 10, totalAmount: 210 };
const pharmacy = { type: 'medicine', quantity: 1, taxRate: 12, taxAmount: 6, totalAmount: 56 };
const bill = {
  id: 'bill-1', date, doctorId: 'doctor', items: [service, pharmacy], grandTotal: 259, amountPaid: 259,
  refundAmount: 25.9, refundDate: '2026-12-04', balanceDue: 0, paymentStatus: 'paid',
};
const payments = [
  { billId: bill.id, kind: 'payment', amount: 59, paymentDate: '2026-12-03T00:00:00.000Z' },
  { billId: bill.id, kind: 'payment', amount: 200, paymentDate: '2026-12-03T19:00:00.000Z' },
  { billId: bill.id, kind: 'refund', amount: 25.9, paymentDate: '2026-12-04T04:00:00.000Z' },
];
const purchase = { invoiceDate: date, amountPaid: 30, items: [{ taxRate: 5, taxAmount: 2.5, totalAmount: 52.5 }] };
const expense = { date, amount: 10 };

test('clinic day-end cash follows posted payment times, GST-inclusive invoices, and actual supplier payments', () => {
  const day = clinicFinance([bill], payments, [purchase], [expense], date);
  assert.equal(day.revenue, 259);
  assert.equal(day.collections, 59);
  assert.equal(day.refunds, 0);
  assert.equal(day.purchaseOutflow, 30);
  assert.equal(day.expenseOutflow, 10);
  assert.equal(day.netCash, 19);
  assert.equal(clinicFinance([bill], payments, [purchase], [expense], '2026-12-04').netCash, 174.1);
  assert.equal(clinicFinance([bill], payments, [purchase], [expense]).netCash, 193.1);
});

test('clinic day-end cash includes legacy initial collections without counting reconciled receipts twice', () => {
  const legacy = { ...bill, amountPaid: 90, refundAmount: 0 };
  const partialReceipt = { billId: bill.id, amount: 60, paymentDate: '2026-12-04' };
  assert.equal(clinicFinance([legacy], [partialReceipt], [], [], date).collections, 30);
  assert.equal(clinicFinance([legacy], [partialReceipt], [], []).collections, 90);
});

test('doctor payout uses service lines after discounts and refunds, and excludes cancelled bills', () => {
  const [payout] = clinicDoctorPayouts([{ id: 'doctor', commissionPercentage: 25 }], [
    bill, { ...bill, id: 'cancelled', paymentStatus: 'cancelled' },
  ]);
  assert.equal(payout.consultations, 1);
  assert.equal(payout.revenue, 175.26);
  assert.equal(payout.payable, 43.82);
  assert.equal(payout.retained, 131.44);
});

test('GST groups recorded lines by rate within the reporting month, including taxable services and odd paise', () => {
  const summary = clinicGstSummary([
    { ...bill, items: [...bill.items, { taxRate: 28, taxAmount: 0.01, totalAmount: 0.05 }] },
    { ...bill, paymentStatus: 'cancelled' },
    { ...bill, date: '2026-11-30' },
  ], [purchase], '2026-12');
  assert.deepEqual(summary.outward, [
    { rate: 5, base: 200, tax: 10 }, { rate: 12, base: 50, tax: 6 }, { rate: 28, base: 0.04, tax: 0.01 },
  ]);
  assert.equal(summary.outwardTax, 16.01);
  assert.equal(summary.inwardTax, 2.5);
  assert.equal(summary.difference, 13.51);
});

test('clinic dates respect the India day boundary, and expiry distinguishes past, due, and unknown dates', () => {
  assert.equal(clinicDate('2026-12-02T18:29:59.000Z'), '2026-12-02');
  assert.equal(clinicDate('2026-12-02T18:30:00.000Z'), date);
  assert.equal(clinicExpiry('2026-12-02', date), 'Expired');
  assert.equal(clinicExpiry(date, date), 'Near Expiry');
  assert.equal(clinicExpiry('2027-02-01', date), 'Near Expiry');
  assert.equal(clinicExpiry('2027-02-02', date), 'Within Date');
  assert.equal(clinicExpiry('2026-02-31', date), 'No expiry date');
  assert.equal(clinicExpiry('', date), 'No expiry date');
});
