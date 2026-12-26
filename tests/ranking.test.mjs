import assert from 'node:assert/strict';
import { test } from 'node:test';
import { topFive } from '../lib/workspace/ranking.ts';

test('dashboard ranking agrees with stable sorting and evaluates each row once', () => {
  for (const size of [0, 1, 4, 5, 6, 100000]) {
    const rows = Array.from({ length: size }, (_, id) => ({ id, score: (id * 37) % 103 - 50 }));
    const expected = rows.toSorted((a, b) => b.score - a.score).slice(0, 5);
    let visits = 0;
    assert.deepEqual(topFive(rows, row => { visits++; return row.score; }), expected);
    assert.equal(visits, size);
  }
});

test('legacy invalid dates rank last and equal party totals retain input order', () => {
  assert.deepEqual(topFive(['invalid', '2026-12-10', '2026-12-11'], Date.parse),
    ['2026-12-11', '2026-12-10', 'invalid']);
  const volumes = new Map([['Alpha', 10], ['Beta', 20], ['Gamma', 20]]);
  assert.deepEqual(topFive(volumes, ([, amount]) => amount), [['Beta', 20], ['Gamma', 20], ['Alpha', 10]]);
});
