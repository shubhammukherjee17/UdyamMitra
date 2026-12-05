import { createHmac, timingSafeEqual } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { GeoPoint, Timestamp, type DocumentData } from 'firebase-admin/firestore';
import { archiveLimit } from '@/lib/workspace/exportModel';
import { SaleError } from '@/lib/sales/server';

type Encoded = null | boolean | number | string | ['array', Encoded[]] | ['map', [string, Encoded][]] |
  ['timestamp', number, number] | ['geopoint', number, number] | ['bytes', string] | ['special-number', string];
export type BackupArchive = {
  version: 1; sourceId: string; owner: string; workspace: Encoded;
  documents: { path: string; data: Encoded }[];
  receipts: { expenseId: string; id: string; bytes: string }[];
};
const maxExpandedBytes = 8 * 1024 * 1024;

function secret() {
  const key = process.env.WORKSPACE_BACKUP_SECRET;
  if (!key || key.length < 32) throw new SaleError(503, 'Configure WORKSPACE_BACKUP_SECRET with at least 32 characters to use workspace backups.');
  return key;
}

export function encodeBackupValue(value: unknown): Encoded {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : ['special-number', String(value)];
  if (value instanceof Timestamp) return ['timestamp', value.seconds, value.nanoseconds];
  if (value instanceof Date) return encodeBackupValue(Timestamp.fromDate(value));
  if (value instanceof GeoPoint) return ['geopoint', value.latitude, value.longitude];
  if (Buffer.isBuffer(value)) return ['bytes', value.toString('base64')];
  if (Array.isArray(value)) return ['array', value.map(encodeBackupValue)];
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return ['map', Object.entries(value).map(([key, item]) => [key, encodeBackupValue(item)])];
  }
  throw new SaleError(422, 'A workspace record contains a Firestore value this backup format cannot preserve.');
}

function decode(value: Encoded): unknown {
  if (!Array.isArray(value)) return value;
  switch (value[0]) {
    case 'timestamp': return new Timestamp(value[1], value[2]);
    case 'geopoint': return new GeoPoint(value[1], value[2]);
    case 'bytes': return Buffer.from(value[1], 'base64');
    case 'special-number': return Number(value[1]);
    case 'array': return value[1].map(decode);
    case 'map': return Object.fromEntries(value[1].map(([key, item]) => [key, decode(item)]));
  }
}

export function decodeBackupDocument(value: Encoded): DocumentData {
  return decode(value) as DocumentData;
}

export function signWorkspaceBackup(archive: BackupArchive) {
  const key = secret();
  const raw = Buffer.from(JSON.stringify(archive));
  if (raw.length > maxExpandedBytes) throw new SaleError(413, 'This workspace exceeds the backup size limit.');
  const payload = gzipSync(raw).toString('base64url');
  const signature = createHmac('sha256', key).update(payload).digest('hex');
  const file = Buffer.from(JSON.stringify({ format: 'udyammitra-backup-v1', payload, signature }));
  if (file.length > archiveLimit) throw new SaleError(413, 'This workspace exceeds the 4 MiB backup file limit.');
  return file;
}

export function verifyWorkspaceBackup(file: unknown): BackupArchive {
  const key = secret();
  if (!file || typeof file !== 'object') throw new SaleError(400, 'Select a UdyamMitra backup file.');
  const { format, payload, signature } = file as Record<string, unknown>;
  if (format !== 'udyammitra-backup-v1' || typeof payload !== 'string' || typeof signature !== 'string' ||
    !/^[0-9a-f]{64}$/.test(signature)) throw new SaleError(400, 'Select a UdyamMitra backup file.');
  const digest = createHmac('sha256', key).update(payload).digest();
  if (!timingSafeEqual(Buffer.from(signature, 'hex'), digest)) throw new SaleError(400, 'The backup signature is invalid.');
  try {
    const archive = JSON.parse(gunzipSync(Buffer.from(payload, 'base64url'), { maxOutputLength: maxExpandedBytes }).toString('utf8')) as BackupArchive;
    if (archive.version !== 1 || !Array.isArray(archive.documents) || !Array.isArray(archive.receipts)) throw new Error();
    return archive;
  } catch {
    throw new SaleError(400, 'The backup file is damaged or unsupported.');
  }
}
