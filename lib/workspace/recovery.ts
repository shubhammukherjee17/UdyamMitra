import { randomUUID } from 'node:crypto';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import { SaleError } from '@/lib/sales/server';
import { workspaceExportId } from '@/lib/workspace/exportModel';
import type { receiptBucket } from '@/lib/expenses/receiptStorage';
import { advance, discardRestore, importFrame, points, restoreStep, start, summary } from '@/lib/workspace/vault';
import { invalid, openFrame } from '@/lib/workspace/vaultCodec';

type Bucket = () => ReturnType<typeof receiptBucket>;
const jobs = '_backupSchedules';
const id = z.uuid();
const index = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const recoveryRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list'), businessId: workspaceExportId, after: id.optional() }),
  z.strictObject({ action: z.literal('schedule'), businessId: workspaceExportId, enabled: z.boolean() }),
  z.strictObject({ action: z.literal('start'), businessId: workspaceExportId, id }),
  z.strictObject({ action: z.literal('advance'), id, index }),
  z.strictObject({ action: z.literal('download'), id, index }),
  z.strictObject({ action: z.literal('import'), id, line: z.string().max(750000) }),
  z.strictObject({ action: z.literal('restore'), id, index, requestId: id }),
  z.strictObject({ action: z.literal('remove'), id }),
  z.strictObject({ action: z.literal('discard'), id, requestId: id }),
]);
const denied = () => new SaleError(403, 'Only the owner can manage this backup.');

async function remove(db: Firestore, uid: string, key: string, automatic = false) {
  const ref = points(db, uid).doc(key);
  const present = await db.runTransaction(async tx => {
    const point = await tx.get(ref);
    if (!point.exists) return false;
    if (automatic && !point.get('automatic')) throw denied();
    if (point.get('restore')) throw new SaleError(409, 'Complete the restore before deleting this recovery point.');
    tx.update(ref, { state: 'deleting' });
    return true;
  });
  if (present) {
    await db.recursiveDelete(ref.collection('frames'));
    await db.recursiveDelete(ref.collection('restores'));
    await db.runTransaction(async tx => {
      if ((await tx.get(ref)).get('state') === 'deleting') tx.delete(ref);
    });
  }
  return { removed: true };
}

export async function manageRecovery(db: Firestore, uid: string, input: z.infer<typeof recoveryRequest>, bucket: Bucket) {
  const vault = points(db, uid);
  if (input.action === 'start') return start(db, uid, input.businessId, input.id);
  if (input.action === 'advance') return advance(db, uid, input.id, input.index, bucket);
  if (input.action === 'restore') return restoreStep(db, uid, input.id, input.requestId, input.index, bucket);
  if (input.action === 'import') return importFrame(db, uid, input.id, input.line);
  if (input.action === 'remove') return remove(db, uid, input.id);
  if (input.action === 'discard') return discardRestore(db, uid, input.id, input.requestId, bucket);
  if (input.action === 'download') {
    const ref = vault.doc(input.id);
    const [point, saved] = await db.getAll(ref, ref.collection('frames').doc(String(input.index)));
    if (point.get('state') !== 'ready' || !saved.exists) throw denied();
    const source = await db.collection('businesses').doc(point.get('source')).get();
    if (source.exists && source.get('ownerId') !== uid) throw denied();
    const line = saved.get('line');
    const { header } = openFrame(uid, line);
    if (header.index !== input.index || header.origin !== point.get('origin')) throw invalid();
    return { line };
  }
  const schedule = db.collection(jobs).doc(input.businessId);
  return db.runTransaction(async tx => {
    const [business, job] = await tx.getAll(db.collection('businesses').doc(input.businessId), schedule);
    if (business.get('ownerId') !== uid) throw denied();
    if (input.action === 'schedule') {
      const sameOwner = job.get('owner') === uid;
      if (sameOwner && job.get('enabled') === input.enabled) return { enabled: input.enabled };
      tx.set(schedule, { owner: uid, enabled: input.enabled, enabledAt: Date.now(),
        ...(input.enabled ? { due: Date.now() } : sameOwner ? { due: FieldValue.delete() } : {}) }, { merge: sameOwner });
      return { enabled: input.enabled };
    }
    let query = vault.orderBy('created', 'desc');
    if (input.after) {
      const cursor = await tx.get(vault.doc(input.after));
      if (!cursor.exists) throw new SaleError(409, 'Refresh recovery points.');
      query = query.startAfter(cursor);
    }
    const page = await tx.get(query.limit(21));
    const enabled = job.get('owner') === uid && job.get('enabled') === true;
    const lastSuccess = job.get('owner') === uid ? job.get('lastSuccess') ?? null : null;
    const stale = Date.now() - Math.max(lastSuccess ?? 0, job.get('enabledAt') ?? 0) > 27 * 3600000;
    return { enabled, lastSuccess, failure: enabled ? job.get('failure') ??
      (stale ? 'Daily backup overdue. Make a manual backup and check the schedule.' : null) : null,
      rows: page.docs.slice(0, 20).map(doc => summary(doc.id, doc.data() as Parameters<typeof summary>[1])),
      next: page.size > 20 ? page.docs[19].id : null };
  });
}

async function scheduled(db: Firestore, source: string, bucket: Bucket, deadline: number) {
  const ref = db.collection(jobs).doc(source);
  const id = randomUUID();
  const claimed = await db.runTransaction(async tx => {
    const [job, workspace] = await tx.getAll(ref, db.collection('businesses').doc(source));
    if (!job.get('enabled') || job.get('due') > Date.now()) return;
    if (!workspace.exists || job.get('owner') !== workspace.get('ownerId')) {
      tx.delete(ref);
      return;
    }
    tx.update(ref, { lease: id, due: Date.now() + 120000 });
    return { uid: job.get('owner') as string, previous: job.get('lease') as string | undefined };
  });
  if (!claimed) return 'skipped';
  const { uid } = claimed;
  let complete = false;
  try {
    let point = await start(db, uid, source, id, true);
    let retries = 0;
    while (point.state === 'saving' && Date.now() < deadline) {
      try {
        point = await advance(db, uid, id, point.frames, bucket);
      } catch (error) {
        const code = Number((error as { code?: number })?.code);
        if (![4, 10, 14, 429, 502, 503, 504].includes(code) || retries >= 2 || Date.now() + 2000 >= deadline) throw error;
        await new Promise(resolve => setTimeout(resolve, 250 * 2 ** retries++));
      }
    }
    complete = point.state === 'ready';
  } finally {
    const prune = await db.runTransaction(async tx => {
      const job = await tx.get(ref);
      if (job.get('lease') !== id) return [];
      const recent: string[] = job.get('recent') ?? [];
      if (complete) recent.unshift(id);
      const pending = [...(job.get('pending') ?? []), ...recent.slice(3)];
      if (claimed.previous) pending.push(claimed.previous);
      if (!complete) pending.push(id);
      tx.update(ref, { recent: recent.slice(0, 3), pending, lease: FieldValue.delete(),
        ...(complete ? { lastSuccess: Date.now() } : {}),
        due: job.get('enabled') ? Date.now() + (complete ? 22 * 3600000 : 900000) : FieldValue.delete(),
        failure: complete ? null : 'Daily backup incomplete. Create a manual recovery point and check the last successful backup.' });
      return pending as string[];
    });
    for (const old of prune) {
      if (Date.now() >= deadline + 4000) break;
      try {
        await remove(db, uid, old, true);
        await ref.update({ pending: FieldValue.arrayRemove(old) });
      } catch { /* A restore in progress pins its point until the next run. */ }
    }
  }
  return complete ? 'created' : 'failed';
}

export async function runBackupQueue(db: Firestore, bucket: Bucket) {
  const deadline = Date.now() + 42000;
  const result = { created: 0, skipped: 0, failed: 0 };
  while (Date.now() < deadline - 6000) {
    const due = await db.collection(jobs).where('due', '<=', Date.now()).orderBy('due').limit(3).get();
    if (due.empty) break;
    const results = await Promise.allSettled(due.docs.map(doc => scheduled(db, doc.id, bucket, deadline)));
    for (const status of results) result[status.status === 'fulfilled' ? status.value : 'failed']++;
    if (due.size < 3 || results.some(entry => entry.status === 'rejected')) break;
  }
  const remaining = await db.collection(jobs).where('due', '<=', Date.now()).limit(1).get();
  return { ...result, backlog: !remaining.empty };
}
