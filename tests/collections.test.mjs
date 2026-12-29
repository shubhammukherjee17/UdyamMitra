import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const aliases = registerHooks({
  resolve(name, context, nextResolve) {
    return nextResolve(name.startsWith('@/') ? new URL(`../${name.slice(2)}.ts`, import.meta.url).href : name, context);
  },
});
const { priority, draft, reason } = await import('../lib/collections/model.ts');
aliases.deregister();

const today = '2026-12-20';
const row = { type: 'sale_invoice', status: 'partially_paid', grandTotal: 210, amountPaid: 100, returnedTotal: 10, dueDate: today };
const plan = { outcome: 'promised', next: '2026-12-19', at: 1, version: 1 };
const bill = { number: 'INV-5', paise: 10000, customer: 'Private buyer', dueDay: today, follow: plan };

test('due dates, scheduled contact and balances determine priority without inventing deadlines', () => {
  const key = (data, next) => priority({ ...row, ...data }, next).collect;
  assert.ok(key({}, plan) < key({}));
  assert.ok(key({}, { ...plan, next: today }) < key({ grandTotal: 5000 }));
  assert.ok(key({ grandTotal: 220 }) < key({}));
  assert.ok(key({ dueDate: '2026-02-30' }).startsWith('undated'));
  assert.equal(key({ dueDate: today + 'T00:00:00.000Z' }), key({}));
  assert.equal(reason(bill, today), 'Promise overdue by 1 day');
  assert.equal(reason(bill, plan.next), 'Payment promised today');
  assert.equal(reason({ ...bill, follow: null, dueDay: '' }, today), 'Confirm a due date');
  assert.equal(reason({ ...bill, follow: null }, today), 'Due today');
  assert.equal(reason({ ...bill, follow: { ...plan, outcome: 'unanswered' } }, today), 'Follow-up overdue by 1 day');
});

test('drafts use current paise and omit contact information and internal history', () => {
  const message = draft(bill, today, 'Test store');
  assert.match(message, /₹100.00/);
  assert.match(message, /INV-5/);
  assert.match(message, /2026-12-19/);
  assert.doesNotMatch(message, /Private buyer/);
});

test('closed, malformed and non-sale records never invite contact', () => {
  for (const change of [{ status: 'paid' }, { status: 'draft' }, { status: 'cancelled' }, { type: 'purchase_invoice' },
    { amountPaid: undefined }, { returnedTotal: 110 }, { grandTotal: NaN }]) {
    const result = priority({ ...row, ...change }, plan);
    assert.equal(result.collect, '');
    assert.equal(result.promiseKey, '');
  }
});

test('100,000 indexed balances keep larger amounts first within the same day', () => {
  let previous = 'z';
  for (let i = 1; i <= 100000; i++) {
    const key = priority({ ...row, grandTotal: 110 + i / 100 }).collect;
    assert.ok(key && key < previous);
    previous = key;
  }
});
