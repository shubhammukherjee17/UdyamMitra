import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { receiptMaxBytes } from '@/lib/expenses/receipt';
import { SaleError } from '@/lib/sales/server';

const partSize = 768 * 1024;
const maxParts = Math.ceil(receiptMaxBytes / partSize);
const missing = () => Object.assign(new Error('Receipt not found'), { code: 404 });
type Options = { metadata: { contentType: string; metadata: { sha256: string } } };

// Keep binary data out of expense queries. Only a committed manifest makes a file visible.
export function firestoreReceipts(db: Firestore) {
  return {
    file(path: string) {
      const match = /^expense-receipts\/([^/]+)\/[^/]+\/[^/]+$/.exec(path);
      if (!match) throw new SaleError(400, 'Invalid receipt location.');
      const folder = db.collection('businesses').doc(match[1]).collection('_receiptObjects');
      const manifest = folder.doc(createHash('sha256').update(path).digest('hex'));
      const parts = Array.from({ length: maxParts }, (_, i) => folder.doc(manifest.id + '-' + i));
      async function getMetadata() {
        const saved = await manifest.get();
        if (!saved.exists) throw missing();
        return [{ size: Number(saved.get('size')), contentType: String(saved.get('contentType')),
          metadata: { sha256: String(saved.get('sha256')) } }] as const;
      }
      return {
        getMetadata,
        async save(bytes: Buffer, { metadata }: Options) {
          const size = bytes.length;
          const sha256 = createHash('sha256').update(bytes).digest('hex');
          if (!size || size > receiptMaxBytes || sha256 !== metadata.metadata.sha256) {
            throw new SaleError(400, 'Invalid receipt contents.');
          }
          // Leave headroom for protocol overhead on transports with a 4 MiB message limit.
          // Large files stage three immutable parts. A retry with the same hash is safe.
          const staged = size > 4 * partSize ? 3 : 0;
          const slice = (i: number) => bytes.subarray(i * partSize, (i + 1) * partSize);
          if (staged) {
            await db.runTransaction(async tx => {
              const [saved, first] = await tx.getAll(manifest, parts[0]);
              if (saved.exists) throw Object.assign(new Error('Receipt exists'), { code: 412 });
              if (first.exists && first.get('sha256') !== sha256) throw new SaleError(409, 'Receipt changed.');
              for (let i = 0; i < staged; i++) tx.set(parts[i], { bytes: slice(i), sha256 });
            });
          }
          const batch = db.batch();
          // Fail publication if a concurrent cleanup removed any staged chunk.
          for (let i = 0; i < staged; i++) batch.update(parts[i], { complete: true });
          batch.create(manifest, { size, contentType: metadata.contentType, sha256 });
          for (let i = staged; i * partSize < size; i++) {
            batch.create(parts[i], { bytes: slice(i) });
          }
          try { await batch.commit(); }
          catch (error) {
            if ((error as { code?: number }).code === 6) throw Object.assign(new Error('Receipt exists'), { code: 412 });
            throw error;
          }
        },
        async download() {
          const [meta] = await getMetadata();
          const snapshots = await db.getAll(...parts.slice(0, Math.ceil(meta.size / partSize)));
          if (snapshots.some(doc => !doc.exists)) throw missing();
          const bytes = Buffer.concat(snapshots.map(doc => doc.get('bytes')));
          if (bytes.length !== meta.size || createHash('sha256').update(bytes).digest('hex') !== meta.metadata.sha256) {
            throw new SaleError(409, 'The receipt could not be verified.');
          }
          return [bytes] as const;
        },
        async delete() {
          const batch = db.batch();
          batch.delete(manifest);
          for (const part of parts) batch.delete(part);
          await batch.commit();
        },
      };
    },
    async deleteFiles({ prefix }: { prefix: string }) {
      const match = /^expense-receipts\/([^/]+)\/$/.exec(prefix);
      if (!match) throw new SaleError(400, 'Invalid receipt cleanup location.');
      await db.recursiveDelete(db.collection('businesses').doc(match[1]).collection('_receiptObjects'));
    },
  };
}
