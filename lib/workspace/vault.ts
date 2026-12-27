import { randomUUID } from 'node:crypto';
import { FieldPath, FieldValue, Timestamp, type DocumentData, type DocumentReference, type Firestore } from 'firebase-admin/firestore';
import { SaleError } from '@/lib/sales/server';
import { OWNER_PERMISSIONS } from '@/types/team';
import { receiptStoragePath, type receiptBucket } from '@/lib/expenses/receiptStorage';
import { receiptMaxBytes, validateReceipt } from '@/lib/expenses/receipt';
import { allowedPath, collections, bankCollections, prepareRestoredDocument, storedReceipt } from '@/lib/workspace/backup';
import { encodeBackupValue, decodeBackupDocument } from '@/lib/workspace/backupCodec';
import { digest, invalid, openFrame, seal, unpack, type Block } from '@/lib/workspace/vaultCodec';

type Bucket = () => ReturnType<typeof receiptBucket>;
type Cursor = { section: number; after: string; sub: number; child: string };
type Progress = { id: string; destination: string; index: number; page: number; count: number; started: string; cancelling?: boolean };
type Point = {
  source: string; origin: string; asOf: number; created: number; name: string;
  frames: number; pages: number; count: number; bytes: number; state: 'saving' | 'importing' | 'ready' | 'deleting';
  cursor?: Cursor; readTime?: Timestamp; automatic: boolean; restore?: Progress;
  pending?: string; part?: number; restored?: string;
};
const sections = [...collections, 'report_snapshots'];
const pageSize = 180;
const expires = 55 * 60_000;
export const points = (db: Firestore, uid: string) => db.collection('_recoveryVault').doc(uid).collection('points');
const frame = (ref: DocumentReference, i: number) => ref.collection('frames').doc(String(i));
const sourceRef = (db: Firestore, source: string) => db.collection('businesses').doc(source);
const reservation = (db: Firestore, id: string) => db.collection('_recoveryReservations').doc(id);
const denied = () => new SaleError(403, 'Only the workspace owner can manage recovery points.');
const busy = () => new SaleError(409, 'This recovery operation changed. Refresh and resume.');
function owner(data: DocumentData | undefined, uid: string, allowMissing = false) {
  if (data ? data.ownerId !== uid : !allowMissing) throw denied();
}
export function summary(id: string, p: Point) {
  return { id, source: p.source, name: p.name, created: p.created, asOf: p.asOf, count: p.count,
    frames: p.frames, bytes: p.bytes, automatic: p.automatic, state: p.state,
    expired: p.state === 'saving' && Date.now() - p.asOf >= expires,
    restoring: p.restore ? { id: p.restore.id, count: p.restore.count, cancelling: !!p.restore.cancelling } : null, restored: p.restored ?? null };
}

export async function start(db: Firestore, uid: string, source: string, id: string, automatic = false) {
  const ref = points(db, uid).doc(id);
  return db.runTransaction(async tx => {
    const [business, saved] = await tx.getAll(sourceRef(db, source), ref);
    owner(business.data(), uid);
    if (saved.exists) {
      if (saved.get('source') !== source || saved.get('automatic') !== automatic) throw busy();
      return summary(id, saved.data() as Point);
    }
    const asOf = business.readTime.toMillis();
    const origin = randomUUID();
    const lines = seal(uid, { source, origin, asOf, index: 0, page: 0, last: false },
      { workspace: encodeBackupValue(business.data()), documents: [], receipts: [] });
    const point: Point = { source, origin, asOf, created: Date.now(), name: String(business.get('name') || 'Workspace').slice(0, 120),
      automatic, state: 'saving', readTime: business.readTime, cursor: { section: 0, after: '', sub: -1, child: '' },
      frames: lines.length, pages: 1, count: 0, bytes: lines.join('').length + lines.length };
    lines.forEach((line, i) => tx.create(frame(ref, i), { line }));
    tx.create(ref, point);
    return summary(id, point);
  });
}

// Read every page at the original Firestore snapshot, even across HTTP retries.
// Finish both child collections for each bank account before advancing to the next.
async function readBlock(db: Firestore, p: Point, bucket: Bucket) {
  const business = sourceRef(db, p.source);
  const cursor = { ...p.cursor! };
  const block: Block = { documents: [], receipts: [] };
  let size = 0, receiptBytes = 0;
  await db.runTransaction(async tx => {
    while (cursor.section < sections.length && block.documents.length < pageSize && size < 2_000_000) {
      const name = sections[cursor.section];
      const child = cursor.sub >= 0;
      const path = child ? 'bank_accounts/' + cursor.after + '/' + bankCollections[cursor.sub] : name;
      const limit = Math.min(pageSize - block.documents.length,
        !child && name === 'bank_accounts' ? 1 : name === 'expenses' ? 12 : pageSize);
      const after = child ? cursor.child : cursor.after;
      const base = name === 'report_snapshots' ? db.collection(name).where('businessId', '==', business.id) : business.collection(path);
      const query = base.orderBy(FieldPath.documentId()).limit(limit);
      const docs = await tx.get(after ? query.startAfter(after) : query);
      for (const doc of docs.docs) {
        const data = doc.data();
        if (name === 'report_snapshots') delete data.shareId;
        const entry = { path: path + '/' + doc.id, data: encodeBackupValue(data) };
        const bytes = Buffer.byteLength(JSON.stringify(entry));
        const attachment = name === 'expenses' ? storedReceipt(data, business.id, doc.id) : null;
        if (block.documents.length && (size + bytes > 2_000_000 ||
            (attachment && (receiptBytes + attachment.size > receiptMaxBytes || block.receipts.length >= 12)))) return;
        if (attachment) {
          if (attachment.size > receiptMaxBytes) throw invalid();
          const [file] = await bucket().file(receiptStoragePath(business.id, doc.id, attachment.id)).download();
          if (file.length !== attachment.size || digest(file) !== attachment.sha256) throw new SaleError(409, 'A receipt changed. Start a new backup.');
          validateReceipt(file, attachment.name, attachment.contentType);
          receiptBytes += attachment.size;
          block.receipts.push({ expenseId: doc.id, id: attachment.id, bytes: file.toString('base64') });
        }
        size += bytes;
        block.documents.push(entry);
        if (child) cursor.child = doc.id;
        else {
          cursor.after = doc.id;
          if (name === 'bank_accounts') cursor.sub = 0;
        }
      }
      if (docs.size < limit) {
        if (child) {
          cursor.child = '';
          if (++cursor.sub === bankCollections.length) cursor.sub = -1;
        } else { cursor.section++; cursor.after = ''; }
      }
    }
  }, { readOnly: true, readTime: p.readTime });
  return { cursor, block };
}

export async function advance(db: Firestore, uid: string, id: string, index: number, bucket: Bucket) {
  const ref = points(db, uid).doc(id);
  const p = (await ref.get()).data() as Point;
  if (!p) throw denied();
  const source = sourceRef(db, p.source);
  owner((await source.get()).data(), uid);
  if (p.state === 'ready' || index < p.frames) return summary(id, p);
  if (p.state !== 'saving' || index !== p.frames) throw busy();
  if (Date.now() - p.asOf >= expires) throw new SaleError(409, 'Snapshot expired. Start a fresh recovery point.');
  const { cursor, block } = await readBlock(db, p, bucket);
  const last = cursor.section === sections.length;
  const lines = seal(uid, { origin: p.origin, source: p.source, asOf: p.asOf, index, page: p.pages, last }, block);
  return db.runTransaction(async tx => {
    const [current, business] = await tx.getAll(ref, source);
    owner(business.data(), uid);
    if (current.get('origin') !== p.origin || current.get('state') === 'deleting') throw busy();
    if (current.get('frames') !== index) return summary(id, current.data() as Point);
    const updated: Point = { ...p, cursor, frames: index + lines.length, pages: p.pages + 1, count: p.count + block.documents.length,
      bytes: p.bytes + lines.join('').length + lines.length, state: last ? 'ready' : 'saving' };
    lines.forEach((line, i) => tx.create(frame(ref, index + i), { line }));
    tx.set(ref, updated);
    return summary(id, updated);
  });
}

export async function importFrame(db: Firestore, uid: string, id: string, line: string) {
  const { header: h } = openFrame(uid, line);
  const ref = points(db, uid).doc(id);
  return db.runTransaction(async tx => {
    const [current, business, existing] = await tx.getAll(ref, sourceRef(db, h.source), frame(ref, h.index));
    owner(business.data(), uid, true);
    const p: Point = current.exists ? current.data() as Point : {
      origin: h.origin, source: h.source, asOf: h.asOf, created: Date.now(), name: 'Imported recovery point', state: 'importing',
      frames: 0, pages: 0, bytes: 0, count: 0, automatic: false,
    };
    if (existing.exists && existing.get('line') === line && p.state !== 'deleting') return summary(id, p);
    if (p.state !== 'importing' || h.origin !== p.origin || h.source !== p.source || h.asOf !== p.asOf ||
        h.index !== p.frames || h.page !== p.pages || (p.part ?? 0) !== h.part || (h.part && p.pending !== h.digest)) throw invalid();
    const end = h.part + 1 === h.parts;
    const updated: Point = { ...p, frames: p.frames + 1, bytes: p.bytes + line.length + 1, pending: h.digest,
      pages: p.pages + Number(end), part: end ? 0 : h.part + 1, count: p.count + (end ? h.records : 0),
      state: end && h.last ? 'ready' : 'importing' };
    tx.create(existing.ref, { line });
    tx.set(ref, updated);
    return summary(id, updated);
  });
}

async function readPage(ref: DocumentReference, uid: string, p: Point, index: number, page: number) {
  const first = openFrame(uid, (await frame(ref, index).get()).get('line'));
  const h = first.header;
  if (h.part || h.origin !== p.origin || h.source !== p.source || h.page !== page || h.index !== index ||
      h.asOf !== p.asOf || h.last !== (index + h.parts === p.frames)) throw invalid();
  const chunks = [first.chunk];
  if (h.parts > 1) {
    const docs = await ref.firestore.getAll(...Array.from({ length: h.parts - 1 }, (_, i) => frame(ref, index + i + 1)));
    docs.forEach((doc, i) => {
      const { header, chunk } = openFrame(uid, doc.get('line'));
      if (header.digest !== h.digest || header.part !== i + 1 || header.origin !== p.origin || header.index !== index + i + 1) throw invalid();
      chunks.push(chunk);
    });
  }
  const block = unpack(chunks, h.digest);
  if (block.documents.length !== h.records) throw invalid();
  return { block, next: index + h.parts, last: h.last };
}

export async function restoreStep(db: Firestore, uid: string, id: string, requestId: string, index: number, bucket: Bucket) {
  const ref = points(db, uid).doc(id);
  const operation = ref.collection('restores').doc(requestId);
  const p = (await ref.get()).data() as Point;
  if (p?.state !== 'ready') throw busy();
  const source = sourceRef(db, p.source);
  owner((await source.get()).data(), uid, true);
  const previous = await operation.get();
  if (previous.get('cancelled')) throw busy();
  if (previous.exists) return { businessId: previous.get('businessId') as string };
  if (!p.restore) {
    if (index !== 0) throw busy();
    const destination = db.collection('businesses').doc();
    const first = await readPage(ref, uid, p, 0, 0);
    const progress: Progress = { id: requestId, destination: destination.id, index: first.next, page: 1, count: 0, started: new Date().toISOString() };
    await db.runTransaction(async tx => {
      const [state, actor, existing, done] = await tx.getAll(ref, db.collection('users').doc(uid), destination, operation);
      if (!actor.exists) throw denied();
      if (existing.exists || done.exists || state.get('state') !== 'ready' || state.get('restore') || state.get('origin') !== p.origin) throw busy();
      tx.create(reservation(db, destination.id), { uid, id });
      tx.update(ref, { restore: progress });
    });
    return { next: progress.index, count: 0 };
  }
  const progress = p.restore;
  if (progress.cancelling || progress.id !== requestId || index > progress.index) throw busy();
  if (index < progress.index) return { next: progress.index, count: progress.count };
  const destination = sourceRef(db, progress.destination);
  const { block, next, last } = await readPage(ref, uid, p, index, progress.page);
  const now = progress.started;
  const rows = block.documents.map(({ path, data }) => {
    if (!allowedPath(path)) throw invalid();
    return { path, data: prepareRestoredDocument(path, decodeBackupDocument(data), destination.id, uid, now) };
  });
  for (const file of block.receipts) {
    const expense = rows.find(row => row.path === 'expenses/' + file.expenseId);
    const receipt = expense && storedReceipt(expense.data, destination.id, file.expenseId);
    const bytes = Buffer.from(file.bytes, 'base64');
    if (!receipt || receipt.id !== file.id || digest(bytes) !== receipt.sha256 || receipt.size !== bytes.length) throw invalid();
    validateReceipt(bytes, receipt.name, receipt.contentType);
    await db.runTransaction(async tx => {
      const guard = await tx.get(reservation(db, destination.id));
      if (guard.get('uid') !== uid || guard.get('id') !== id || guard.get('cancelling')) throw busy();
      if (!guard.get('files')) tx.update(guard.ref, { files: true });
    });
    const target = bucket().file(receiptStoragePath(destination.id, file.expenseId, receipt.id));
    try {
      await target.save(bytes, { resumable: false, preconditionOpts: { ifGenerationMatch: 0 },
        metadata: { contentType: receipt.contentType, cacheControl: 'private, no-store', metadata: { sha256: receipt.sha256 } } });
    } catch (e) {
      if (Number((e as { code?: number }).code) !== 412 || digest((await target.download())[0]) !== receipt.sha256) throw e;
    }
  }
  const root = last ? (await readPage(ref, uid, p, 0, 0)).block.workspace : null;
  return db.runTransaction(async tx => {
    const profile = db.collection('users').doc(uid);
    const claim = reservation(db, destination.id);
    const [current, actor, original, guard, dest, done] = await tx.getAll(ref, profile, source, claim, destination, operation);
    if (done.get('cancelled')) throw busy();
    if (done.exists) return { businessId: done.get('businessId') as string };
    owner(original.data(), uid, true);
    if (!actor.exists || guard.get('uid') !== uid || guard.get('id') !== id || dest.exists ||
        current.get('restore.id') !== requestId || current.get('restore.cancelling') || current.get('restore.index') !== index) throw busy();
    for (const { path, data } of rows) {
      const target = path.startsWith('report_snapshots/') ? db.collection('report_snapshots').doc() : db.doc(destination.path + '/' + path);
      tx.create(target, data);
    }
    const count = progress.count + rows.length;
    if (!last) {
      tx.update(ref, { restore: { ...progress, index: next, page: progress.page + 1, count } });
      return { next, count };
    }
    if (!root || count !== p.count || progress.page + 1 !== p.pages) throw invalid();
    const business = decodeBackupDocument(root);
    tx.create(destination, { ...business, id: destination.id, ownerId: uid, createdAt: now,
      name: String(business.name || 'Workspace').slice(0, 120) + ' (restored)' });
    tx.create(destination.collection('members').doc(uid), { uid, role: 'owner', status: 'active', permissions: OWNER_PERMISSIONS,
      email: actor.get('email') ?? '', displayName: actor.get('name') ?? 'Owner', invitedBy: 'system', createdAt: now, updatedAt: now });
    tx.update(profile, { currentBusinessId: destination.id, businesses: FieldValue.arrayUnion({ businessId: destination.id, role: 'owner' }) });
    tx.create(operation, { businessId: destination.id });
    tx.update(ref, { restore: FieldValue.delete(), restored: destination.id });
    tx.delete(claim);
    return { businessId: destination.id };
  });
}

// Only a server-reserved, unpublished destination can be discarded. Mark it
// first so no racing restore can publish it while cleanup is in progress.
export async function discardRestore(db: Firestore, uid: string, id: string, requestId: string, bucket: Bucket) {
  const ref = points(db, uid).doc(id);
  const operation = ref.collection('restores').doc(requestId);
  const target = await db.runTransaction(async tx => {
    const [state, done] = await tx.getAll(ref, operation);
    if (done.get('cancelled')) return null;
    const progress = state.get('restore') as Progress | undefined;
    if (done.exists || progress?.id !== requestId) throw busy();
    const destination = sourceRef(db, progress.destination);
    const [guard, workspace] = await tx.getAll(reservation(db, destination.id), destination);
    if (workspace.exists || guard.get('uid') !== uid || guard.get('id') !== id) throw busy();
    if (guard.get('cleanupUntil') > Date.now()) throw busy();
    tx.update(guard.ref, { cancelling: true, cleanupUntil: Date.now() + 65000 });
    tx.update(ref, { 'restore.cancelling': true });
    return { destination, files: guard.get('files') === true };
  });
  if (!target) return { discarded: true };
  const { destination, files } = target;
  if (files) await bucket().deleteFiles({ prefix: 'expense-receipts/' + destination.id + '/' });
  const reports = db.collection('report_snapshots').where('businessId', '==', destination.id).limit(200);
  for (let page = await reports.get(); !page.empty; page = await reports.get()) {
    const batch = db.batch();
    page.docs.forEach(doc => batch.delete(doc.ref));
    await batch.commit();
  }
  await db.recursiveDelete(destination);
  await db.runTransaction(async tx => {
    if ((await tx.get(ref)).get('restore.id') !== requestId) throw busy();
    tx.delete(reservation(db, destination.id));
    tx.update(ref, { restore: FieldValue.delete() });
    tx.create(operation, { cancelled: true });
  });
  return { discarded: true };
}
