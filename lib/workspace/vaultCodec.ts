import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import type { BackupArchive } from '@/lib/workspace/backupCodec';
import { SaleError } from '@/lib/sales/server';

export type Block = Partial<Pick<BackupArchive, 'workspace'>> & Pick<BackupArchive, 'documents' | 'receipts'>;
export type Header = {
  origin: string; source: string; asOf: number; index: number; page: number;
  part: number; parts: number; last: boolean; records: number; digest: string;
};
const frameSize = 540 * 1024;
const maxBlock = 12 * 1024 * 1024;
const magic = 'UM2';
export const invalid = () => new SaleError(400, 'Incomplete, damaged or unauthorized recovery file.');
export const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

function key(uid: string) {
  const secret = process.env.WORKSPACE_BACKUP_SECRET;
  if (!secret || secret.length < 32) throw new SaleError(503, 'The workspace backup key is unavailable.');
  return Buffer.from(hkdfSync('sha256', secret, 'udyammitra-v2', uid, 32));
}

// Authenticate each transport frame before persisting imports. The header lives
// inside the ciphertext and binds the frame to its snapshot, page and position.
export function seal(uid: string, info: Pick<Header, 'origin' | 'source' | 'asOf' | 'index' | 'page' | 'last'>, block: Block) {
  const raw = Buffer.from(JSON.stringify(block));
  if (raw.length > maxBlock) throw new SaleError(413, 'A record is too large to archive safely.');
  const bytes = gzipSync(raw, { level: 4 });
  const parts = Math.ceil(bytes.length / frameSize);
  const hash = digest(bytes);
  return Array.from({ length: parts }, (_, part) => {
    const header: Header = { ...info, index: info.index + part, part, parts, digest: hash, records: block.documents.length };
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key(uid), iv);
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(header) + '\n'),
      cipher.update(bytes.subarray(part * frameSize, (part + 1) * frameSize)), cipher.final()]);
    return magic + '.' + Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
  });
}

export function openFrame(uid: string, line: string) {
  const material = key(uid);
  try {
    if (!line.startsWith(magic + '.') || line.length > 750000) throw invalid();
    const bytes = Buffer.from(line.slice(4), 'base64url');
    if (bytes.toString('base64url') !== line.slice(4)) throw invalid();
    const decipher = createDecipheriv('aes-256-gcm', material, bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const raw = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
    const pos = raw.indexOf(10);
    const header = JSON.parse(raw.subarray(0, pos).toString()) as Header;
    return { header, chunk: raw.subarray(pos + 1) };
  } catch { throw invalid(); }
}

export function unpack(chunks: Buffer[], hash: string): Block {
  const bytes = Buffer.concat(chunks);
  if (digest(bytes) !== hash) throw invalid();
  return JSON.parse(gunzipSync(bytes, { maxOutputLength: maxBlock }).toString()) as Block;
}
