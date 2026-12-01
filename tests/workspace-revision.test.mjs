import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRevision } from '../lib/workspace/revision.ts';

test('Delayed workspace results cannot commit after a switch or a return to the same workspace', async () => {
  const revision = createRevision();
  const records = [];
  let resolveOldRead;
  const oldRead = new Promise((resolve) => { resolveOldRead = resolve; });
  const originalWorkspace = revision.capture();
  const commitOldRead = oldRead.then((record) => {
    if (originalWorkspace()) records.push(record);
  });

  revision.invalidate();
  const secondWorkspace = revision.capture();
  assert.equal(secondWorkspace(), true);
  revision.invalidate();
  assert.equal(secondWorkspace(), false);

  const returnedWorkspace = revision.capture();
  if (returnedWorkspace()) records.push('current A');
  resolveOldRead('old A');
  await commitOldRead;

  assert.deepEqual(records, ['current A']);
});
