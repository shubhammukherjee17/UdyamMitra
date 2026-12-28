import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PostingBusy, runPosting } from '../lib/transactions/runPosting.ts';

const closed = { code: 3, details: 'Transaction is invalid or closed.' };

test('overlapping writes wait fairly while unrelated items and businesses keep moving', async () => {
  const db = { runTransaction: write => write() };
  const gate = Promise.withResolvers();
  const seen = [];
  const run = (name, keys, workspace = 'one') => runPosting(db, async () => {
    seen.push(name);
    if (name === 'first') { await gate.promise; throw Error('failed write'); }
    return name;
  }, { workspace, keys });
  const first = assert.rejects(run('first', ['A', 'A']), /failed write/);
  const both = run('both', ['B', 'A']);
  const later = run('later', ['B']);
  await Promise.all([run('free', ['C']), run('other', ['A'], 'two')]);
  assert.deepEqual(seen, ['first', 'free', 'other']);
  gate.resolve();
  await Promise.all([first, both, later]);
  assert.deepEqual(seen.slice(-2), ['both', 'later']);
});

test('pending work expires before starting and cannot post after the caller retries', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const db = { runTransaction: write => write() };
  const gate = Promise.withResolvers();
  const scope = { workspace: 'busy', keys: ['doc'] };
  const first = runPosting(db, () => gate.promise, scope);
  let starts = 0;
  const next = () => runPosting(db, async () => ++starts, scope);
  const queued = Array.from({ length: 64 }, () => assert.rejects(next(), PostingBusy));
  await assert.rejects(next(), PostingBusy);
  t.mock.timers.tick(8001);
  await Promise.all(queued);
  gate.resolve();
  await first;
  assert.equal(starts, 0);
  assert.equal(await next(), 1);
});

test('a retried transaction holds its slot until the second attempt settles', async () => {
  let calls = 0;
  const gate = Promise.withResolvers();
  const retryStarted = Promise.withResolvers();
  const db = { runTransaction: write => write(++calls) };
  const scope = { workspace: 'one', keys: ['item'] };
  const first = runPosting(db, async attempt => {
    if (attempt === 1) throw closed;
    retryStarted.resolve();
    return gate.promise;
  }, scope);
  await retryStarted.promise;
  const next = runPosting(db, async attempt => attempt, scope);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 2);
  gate.resolve('done');
  assert.deepEqual(await Promise.all([first, next]), ['done', 3]);
});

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
