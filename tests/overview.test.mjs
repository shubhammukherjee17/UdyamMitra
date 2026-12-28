import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const aliases = registerHooks({ resolve(name, context, next) {
  return next(name.startsWith('@/') ? new URL('../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
} });
const { shareReads, invoicePreview } = await import('../lib/transactions/overview.ts');
aliases.deregister();

test('overview shares only in-flight identical reads within one workspace and database', async () => {
  const business = { firestore: {}, path: 'businesses/a' };
  let reads = 0;
  const run = shareReads(async () => ++reads);
  const first = run(business, 'term', undefined, false, { exact: true });
  assert.equal(first, run({ ...business }, 'term', undefined, false, { exact: true }));
  for (const args of [[{ ...business, path: 'businesses/b' }], [{ ...business, firestore: {} }]]) {
    assert.notEqual(first, run(...args, 'term', undefined, false, { exact: true }));
  }
  assert.notEqual(first, run(business, 'term', undefined, true, { exact: true }));
  assert.notEqual(first, run(business, 'term', undefined, false, { exact: false }));
  assert.notEqual(first, run(business, 'term', { id: 'cursor' }, false, { exact: true }));
  assert.equal(await first, 1);
  assert.equal(await run(business, 'term', undefined, false, { exact: true }), 7);
  const fail = shareReads(async () => { if (++reads === 8) throw Error('offline'); return reads; });
  await assert.rejects(fail(business), /offline/);
  assert.equal(await fail(business), 9);
});

test('compact rows recognize older scanned drafts and omit private details and lines', () => {
  const row = invoicePreview({ type: 'purchase_invoice', status: 'unpaid', category: 'Scanned Receipt',
    items: [{ description: 'sample' }], amountPaid: 0, grandTotal: 300, partyName: 'Supplier', number: 'B', notes: 'private' });
  assert.deepEqual(row, { partyName: 'Supplier', number: 'B', amountPaid: 0, grandTotal: 300, status: 'draft' });
});
