import { drainDue, runWindow } from '@/lib/firebase/workQueue';
import { createHash, randomUUID } from 'node:crypto';
import { FieldPath, FieldValue, type DocumentReference, type DocumentSnapshot, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { addCalendarDays, scheduleDay, scheduleDueAt } from '@/lib/recurring/schedule';
import { invoiceReminder, stockReminder, type ReminderAlert, type ReminderPreferences, type ReminderScan } from '@/lib/reminders/model';
import { briefingId, deliverBriefing } from '@/lib/reminders/briefingRunner';
import { SaleError } from '@/lib/sales/server';
import type { Item, Transaction as Invoice } from '@/types';

export const reminderSchedules = '_reminderSchedules';
export const reminderAlerts = 'reminder_alerts';
export const reminderHistory = 'reminder_runs';
const pageSize = 35;
const workers = 8;
export const reminderMetrics = () => ({ sourceReads: 0, stateReads: 0, visits: 0, alertWrites: 0 });
type Metrics = ReturnType<typeof reminderMetrics>;
const pagesPerVisit = 8;
const retryDelay = 60 * 60_000;

type Progress = { startedAt: number; delivered: number; phase: 'sales' | 'inventory'; afterId?: string; afterDue?: string };
type Lease = { id: string; until: number };
type Schedule = { preferences: ReminderPreferences; wakeAt?: number; progress?: Progress; lease?: Lease };
type Result = { delivered: number; status: 'completed' | 'pending' | 'failed' | 'disabled' };

export const reminderScheduleRef = (business: DocumentReference) => business.collection(reminderSchedules).doc('in-app');

function sourcePage(business: DocumentReference, progress: Progress, today: string, leadDays: number) {
  if (progress.phase === 'sales') {
    let query = business.collection('transactions').where('type', '==', 'sale_invoice')
      .where('dueDate', '<', addCalendarDays(today, leadDays + 1)).orderBy('dueDate').orderBy(FieldPath.documentId());
    if (progress.afterId && progress.afterDue) query = query.startAfter(progress.afterDue, progress.afterId);
    return query.select('type', 'dueDate', 'status', 'grandTotal', 'amountPaid', 'returnedTotal', 'number').limit(pageSize);
  }
  let query = business.collection('items').where('type', '==', 'product').orderBy(FieldPath.documentId());
  if (progress.afterId) query = query.startAfter(progress.afterId);
  return query.select('type', 'name', 'currentStock', 'lowStockAlertLimit', 'unit').limit(pageSize);
}

async function deliverInvoiceAlerts(tx: Transaction, business: DocumentReference, sources: DocumentSnapshot[], today: string, leadDays: number, now: number, metrics?: Metrics) {
  const candidates = sources.flatMap(doc => {
    const alert = invoiceReminder({ ...doc.data(), id: doc.id } as Invoice, today, leadDays);
    if (!alert) return [];
    const key = createHash('sha256').update(JSON.stringify([doc.id, alert.due, alert.stage])).digest('hex');
    const { title, detail } = alert;
    return [{ ref: business.collection(reminderAlerts).doc(key), kind: 'sales' as const, sourceId: doc.id, title, detail, deliveredAt: now }];
  });
  if (metrics) metrics.stateReads += candidates.length;
  const existing = candidates.length ? await tx.getAll(...candidates.map(candidate => candidate.ref)) : [];
  let delivered = 0;
  candidates.forEach(({ ref, ...alert }, index) => {
    if (existing[index].exists) return;
    tx.create(ref, alert satisfies Omit<ReminderAlert, 'id'>);
    delivered++;
  });
  return delivered;
}

async function deliverStockAlerts(tx: Transaction, business: DocumentReference, sources: DocumentSnapshot[], now: number, metrics?: Metrics) {
  if (metrics) metrics.stateReads += sources.length;
  const states = sources.length ? await tx.getAll(...sources.map(doc => business.collection('_reminderStock').doc(doc.id))) : [];
  let delivered = 0;
  sources.forEach((doc, index) => {
    const alert = stockReminder({ ...doc.data(), id: doc.id } as Item);
    const state = states[index];
    if (alert && !state.exists) {
      tx.create(state.ref, { since: now });
      tx.create(business.collection(reminderAlerts).doc(), {
        ...alert, kind: 'inventory', sourceId: doc.id, deliveredAt: now,
      } satisfies Omit<ReminderAlert, 'id'>);
      delivered++;
    }
    if (!alert && state.exists) tx.delete(state.ref);
  });
  return delivered;
}

function storeScan(tx: Transaction, business: DocumentReference, entry: Omit<ReminderScan, 'id'>) {
  tx.create(business.collection(reminderHistory).doc(), entry);
}

function isWriteConflict(error: unknown) {
  const code = (error as { code?: number } | null)?.code;
  return code === 5 || code === 9 || code === 10;
}

async function releaseLease(ref: DocumentReference, lease: Lease) {
  const stored = await ref.get();
  if (stored.get('lease.id') !== lease.id || !stored.updateTime) return;
  try {
    await ref.update({ lease: FieldValue.delete() }, { lastUpdateTime: stored.updateTime });
  } catch (error) {
    if (!isWriteConflict(error)) throw error;
  }
}

export async function scanWorkspaceReminders(
  business: DocumentReference, now: number, deadline: number, actor?: string, metrics?: Metrics, resume = false,
): Promise<Result> {
  const ref = reminderScheduleRef(business);
  const db = business.firestore;
  const lease: Lease = { id: randomUUID(), until: deadline + 15_000 };
  let claimed = false;
  let attemptedVersion: DocumentSnapshot['updateTime'];
  let attemptedAt = now;
  let delivered = 0;
  try {
    for (let page = 0; page < pagesPerVisit && Date.now() < deadline; page++) {
      const result = await db.runTransaction(async tx => {
        const [snapshot, workspace] = await tx.getAll(ref, business);
        if (actor && workspace.get('ownerId') !== actor) throw new SaleError(403, 'Only the workspace owner can run reminders.');
        const saved = snapshot.data() as Schedule | undefined;
        if (!workspace.exists || !saved || !(saved.preferences.invoices || saved.preferences.stock) ||
            (claimed && saved.lease?.id !== lease.id)) {
          return { status: 'disabled' as const, delivered: 0 };
        }
        // Single-page jobs are atomic. Persist a lease only when crossing transactions.
        if (!claimed) {
          const cutoff = now + (resume && saved.progress ? 1 : 0);
          if (!actor && (saved.wakeAt ?? Infinity) > cutoff) return { status: 'completed' as const, delivered: 0 };
          if ((saved.lease?.until ?? 0) > Date.now()) return { status: 'pending' as const, delivered: 0, busy: true };
        }
        attemptedVersion = snapshot.updateTime;
        const { preferences } = saved;
        const progress: Progress = saved.progress ?? {
          startedAt: now, phase: preferences.invoices ? 'sales' : 'inventory', delivered: 0,
        };
        attemptedAt = progress.startedAt;
        const today = scheduleDay(now, preferences.timeZone);
        // A single transactional projection validates current values and protects the cursor.
        const candidates = await tx.get(sourcePage(business, progress, today, preferences.leadDays));
        if (metrics) metrics.sourceReads += candidates.size;
        const sources = candidates.docs;
        const last = sources.at(-1);
        const after = candidates.size === pageSize && last ? {
          afterId: last.id, ...(progress.phase === 'sales' ? { afterDue: last.get('dueDate') as string } : {}),
        } : undefined;
        const count = progress.phase === 'sales'
          ? await deliverInvoiceAlerts(tx, business, sources, today, preferences.leadDays, now, metrics)
          : await deliverStockAlerts(tx, business, sources, now, metrics);
        const total = progress.delivered + count;
        const nextPhase = after ? progress.phase : progress.phase === 'sales' && preferences.stock ? 'inventory' : undefined;
        if (nextPhase) {
          const updated: Progress = { startedAt: progress.startedAt, delivered: total, phase: nextPhase, ...after };
          tx.update(ref, { lease, progress: updated, wakeAt: now + 1 });
          return { status: 'pending' as const, delivered: count };
        }
        const wakeAt = scheduleDueAt(addCalendarDays(today, 1), preferences.timeZone);
        tx.update(ref, { progress: FieldValue.delete(), lease: FieldValue.delete(), wakeAt });
        storeScan(tx, business, { startedAt: progress.startedAt, finishedAt: now, delivered: total, status: 'completed' });
        return { status: 'completed' as const, delivered: count };
      });
      if ('busy' in result) return { status: 'pending', delivered };
      claimed = result.status === 'pending';
      if (metrics) metrics.alertWrites += result.delivered;
      delivered += result.delivered;
      if (result.status !== 'pending') return { status: result.status, delivered };
    }
    return { status: 'pending', delivered };
  } catch (error) {
    if (error instanceof SaleError) throw error;
    await db.runTransaction(async tx => {
      const snapshot = await tx.get(ref);
      const current = snapshot.data() as Schedule | undefined;
      // Never overwrite a concurrent settings change or another worker's success.
      if (!current || (claimed ? current.lease?.id !== lease.id :
          !snapshot.updateTime || !attemptedVersion?.isEqual(snapshot.updateTime))) return;
      const message = 'The inbox could not be updated. Undelivered reminders will be retried.';
      tx.update(ref, { lease: FieldValue.delete(), wakeAt: now + retryDelay });
      storeScan(tx, business, { startedAt: attemptedAt, finishedAt: now,
        delivered: current.progress?.delivered ?? 0, status: 'failed', message });
    });
    console.error('Reminder inbox delivery failed.');
    return { status: 'failed', delivered };
  } finally {
    if (claimed) await releaseLease(ref, lease);
  }
}

export async function runReminderQueue(db: Firestore, now = Date.now(), deadline = Date.now() + 42_000,
  metrics = reminderMetrics()) {
  const query = db.collectionGroup(reminderSchedules).where('wakeAt', '<=', now).orderBy('wakeAt').select('wakeAt');
  const counts = { checked: 0, delivered: 0, failed: 0, pending: 0 };
  const retries: DocumentReference[] = [];
  const failed = () => { counts.failed++; console.error('Reminder scan could not run.'); };
  async function visit(ref: DocumentReference, retry = false) {
    const business = ref.parent.parent;
    if (!business || business.parent.path !== 'businesses' || ![briefingId, 'in-app'].includes(ref.id)) return;
    if (!retry) counts.checked++;
    else counts.pending--;
    metrics.visits++;
    const slice = Math.min(deadline, Date.now() + 8000);
    const result = ref.id === briefingId
      ? await deliverBriefing(business, now, slice, undefined, metrics)
      : await scanWorkspaceReminders(business, now, slice, undefined, metrics, retry);
    counts.delivered += result.delivered;
    if (result.status === 'failed') counts.failed++;
    if (result.status === 'pending') {
      counts.pending++;
      if (retries.length < 128) retries.push(ref);
    }
  }
  const backlog = await drainDue(query, workers, deadline, doc => visit(doc.ref), failed);
  // First serve remaining businesses. Spend spare capacity on bounded follow-up rounds.
  for (let round = 0; !backlog && retries.length && round < 4 && Date.now() < deadline; round++) {
    await runWindow(retries.splice(0), workers, deadline, ref => visit(ref, true), failed);
  }
  return backlog || counts.pending ? { ...counts, backlog: true } : counts;
}
