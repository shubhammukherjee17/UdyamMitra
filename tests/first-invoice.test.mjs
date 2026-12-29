import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { invoiceReceived, storeDraft, readDraft, clearDraft } from '../lib/sales/invoiceDraft.ts';
import { invoicePayment } from '../lib/sales/invoice.ts';

test('first sale requires a deliberate payment choice and follows the recalculated total', () => {
  assert.throws(() => invoiceReceived('', 0, 100), /Choose/);
  for (const partial of [-1, 0, 100, 101, NaN, Infinity]) {
    assert.throws(() => invoiceReceived('partial', partial, 100), /part payment/);
  }
  assert.equal(invoiceReceived('full', 22, 123.45), 123.45);
  assert.equal(invoiceReceived('credit', 22, 123.45), 0);
  assert.equal(invoicePayment(invoiceReceived('partial', 47.5, 100), 10000).status, 'partially_paid');
});

test('a tab draft preserves the same request across retries, expires and stays scoped', t => {
  let raw;
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: () => raw, setItem: (_, value) => { raw = value; }, removeItem: () => { raw = undefined; },
  } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous);
    else delete globalThis.sessionStorage;
  });
  const request = randomUUID();
  const form = { partyId: 'walk-in', number: 'INV-1234', date: '2026-12-28', dueDate: '',
    items: [], amountPaid: 50, payment: 'full', customerName: 'Test customer' };
  assert.equal(storeDraft('owner-a', request, form), true);
  assert.equal(readDraft('other'), undefined);
  assert.equal(readDraft('owner-a').requestId, request);
  assert.deepEqual(readDraft('owner-a').form, form);
  raw = JSON.stringify({ ...JSON.parse(raw), time: Date.now() - 9 * 3600000 });
  assert.equal(readDraft('owner-a'), undefined);
  assert.equal(raw, undefined);
  raw = 'malformed';
  assert.equal(readDraft('owner-a'), undefined);
  storeDraft('owner-a', request, form);
  clearDraft();
  assert.equal(readDraft('owner-a'), undefined);
});
