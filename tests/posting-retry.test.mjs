import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runPosting } from '../lib/transactions/runPosting.ts';

const closed = { code: 3, details: 'Transaction is invalid or closed.' };

test('posting retries a closed transaction with fresh reads exactly once', async () => {
  let attempts = 0;
  const db = { runTransaction: write => write(++attempts) };
  assert.equal(await runPosting(db, async attempt => {
    if (attempt === 1) throw closed;
    return attempt;
  }), 2);
  attempts = 0;
  await assert.rejects(runPosting(db, async () => { throw closed; }), error => error === closed);
  assert.equal(attempts, 2);
});

test('posting does not replay other errors', async () => {
  for (const failure of [{ code: 3, details: 'Invalid document' }, { code: 6 }, new Error('Rejected')]) {
    let attempts = 0;
    const db = { runTransaction: async () => { attempts++; throw failure; } };
    await assert.rejects(runPosting(db, () => {}), error => error === failure);
    assert.equal(attempts, 1);
  }
});
