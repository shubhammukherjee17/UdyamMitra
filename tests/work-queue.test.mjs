import test from 'node:test';
import assert from 'node:assert/strict';
import { drainDue, runWindow } from '../lib/firebase/workQueue.ts';

test('a slow business does not block free workers, errors are isolated and concurrency stays bounded', async () => {
  const ids = Array.from({ length: 100000 }, (_, i) => i);
  const seen = new Set();
  let active = 0, peak = 0, failures = 0;
  const gate = Promise.withResolvers();
  const started = await runWindow(ids, 8, Infinity, async id => {
    peak = Math.max(++active, peak);
    seen.add(id);
    try {
      if (id === 0) await gate.promise;
      if (id === 9) gate.resolve();
      if (id % 1000 === 5) throw Error('isolated job failure');
      await Promise.resolve();
    } finally { active--; }
  }, () => failures++);
  assert.equal(started, ids.length);
  assert.equal(seen.size, ids.length);
  assert.equal(peak, 8);
  assert.equal(active, 0);
  assert.equal(failures, 100);
});

test('queue detects expired budgets, equal timestamps across pages and a deadline inside a page', async t => {
  const jobs = Array.from({ length: 33 }, (_, id) => ({ id, due: 1 }));
  function query(start = 0) {
    return {
      startAfter: doc => query(doc.id + 1),
      limit: size => ({ get: async () => {
        const docs = jobs.slice(start, start + size);
        return { docs, size: docs.length, empty: !docs.length };
      } }),
    };
  }
  t.mock.timers.enable({ apis: ['Date'], now: 100 });
  const seen = [];
  const visit = async job => { seen.push(job.id); t.mock.timers.tick(1); };
  assert.equal(await drainDue(query(), 2, 100, visit, assert.fail), true);
  assert.equal(await drainDue(query(), 2, 105, visit, assert.fail), true);
  assert.equal(seen.length, 5);
  assert.equal(await drainDue(query(5), 2, Infinity, visit, assert.fail), false);
  assert.deepEqual(seen, jobs.map(j => j.id));
  assert.equal(await drainDue(query(33), 2, 100, visit, assert.fail), false);
});
