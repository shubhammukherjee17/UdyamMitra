import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runIdempotentTransaction } from '../lib/firebase/idempotentTransaction.ts';

const closed = { code: 3, details: 'Transaction is invalid or closed.' };

test('a closed transaction starts fresh and sees the decision already committed', async () => {
  let calls = 0;
  const db = { runTransaction: fn => fn({ attempt: ++calls }) };
  const result = await runIdempotentTransaction(db, async tx => {
    if (tx.attempt === 1) throw closed;
    return 'approved';
  });
  assert.equal(result, 'approved');
  assert.equal(calls, 2);
});

test('replay is bounded and skips unrelated invalid input and permission errors', async () => {
  for (const error of [closed, { code: 3, details: 'Bad value' }, { ...closed, code: 7 }]) {
    let calls = 0;
    const db = { runTransaction: async () => { calls++; throw error; } };
    await assert.rejects(runIdempotentTransaction(db, async () => {}), e => e === error);
    assert.equal(calls, error === closed ? 2 : 1);
  }
});
