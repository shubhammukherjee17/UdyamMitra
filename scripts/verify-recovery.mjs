import { createReadStream } from 'node:fs';
import { registerHooks } from 'node:module';

export async function verifyRecovery(stream, uid) {
  if (!uid || !process.env.WORKSPACE_BACKUP_SECRET) throw Error('Original owner UID and recovery key required.');
  const aliases = registerHooks({
    resolve(name, context, resolve) {
      return resolve(name.startsWith('@/') ? new URL('../' + name.slice(2) + '.ts', import.meta.url).href : name, context);
    },
  });
  try {
    const { openFrame, unpack, invalid } = await import('../lib/workspace/vaultCodec.ts');
    let partial = '', first, page, complete = false;
    let frames = 0, pages = 0, records = 0, receipts = 0;
    const parts = [];
    function accept(line) {
      const { header: h, chunk } = openFrame(uid, line);
      first ??= h;
      if (!parts.length) page = h;
      if (complete || h.origin !== first.origin || h.asOf !== first.asOf || h.source !== first.source ||
          h.index !== frames || h.page !== pages || h.part !== parts.length || h.parts !== page.parts ||
          h.parts > 24 || h.digest !== page.digest || h.last !== page.last || h.records !== page.records) throw invalid();
      parts.push(chunk);
      frames++;
      if (parts.length === h.parts) {
        const block = unpack(parts, h.digest);
        if (block.documents.length !== h.records || (!pages && !block.workspace)) throw invalid();
        records += h.records;
        receipts += block.receipts.length;
        parts.length = 0;
        pages++;
        complete = h.last;
      }
    }
    for await (const bytes of stream) {
      const lines = (partial + bytes.toString('latin1')).split('\n');
      partial = lines.pop();
      if (partial.length > 750000) throw invalid();
      for (const line of lines) accept(line);
    }
    if (partial) accept(partial);
    if (!complete || parts.length) throw invalid();
    return { frames, pages, records, receipts };
  } finally { aliases.deregister(); }
}

if (import.meta.main) {
  try {
    if (!process.argv[2] || !process.env.RECOVERY_OWNER_UID) throw Error();
    console.log('Verified encrypted archive', await verifyRecovery(createReadStream(process.argv[2]), process.env.RECOVERY_OWNER_UID));
  } catch {
    console.error('Cannot verify archive. Check the path, original owner UID, secret and file integrity.');
    process.exitCode = 1;
  }
}
