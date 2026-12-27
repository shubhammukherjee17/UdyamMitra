import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { registerHooks } from 'node:module';
import { verifyRecovery } from '../scripts/verify-recovery.mjs';

test('offline archive drill authenticates independent copies, ordering, completion and owner key', async () => {
  process.env.WORKSPACE_BACKUP_SECRET = randomBytes(32).toString('hex');
  const hooks = registerHooks({
    resolve(name, context, resolve) {
      return resolve(name.startsWith('@/') ? new URL('../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
    },
  });
  const { seal } = await import('../lib/workspace/vaultCodec.ts');
  hooks.deregister();
  const meta = { source: 'source', asOf: 100, origin: 'synthetic' };
  const start = seal('owner', { ...meta, page: 0, index: 0, last: false }, { workspace: {}, documents: [], receipts: [] });
  const end = seal('owner', { ...meta, page: 1, index: 1, last: true },
    { documents: [{ bytes: randomBytes(700000).toString('base64') }], receipts: [] });
  const file = Buffer.from([...start, ...end].join('\n') + '\n');
  assert.deepEqual(await verifyRecovery([file.subarray(0, 15), file.subarray(15)], 'owner'),
    { frames: 3, pages: 2, records: 1, receipts: 0 });
  for (const lines of [start, end, [...start, ...end.reverse()], [...start, ...start], [file, file]]) {
    await assert.rejects(verifyRecovery([Buffer.from(lines.join('\n'))], 'owner'));
  }
  await assert.rejects(verifyRecovery([file], 'stranger'));
  process.env.WORKSPACE_BACKUP_SECRET = randomBytes(32).toString('hex');
  await assert.rejects(verifyRecovery([file], 'owner'));
});
