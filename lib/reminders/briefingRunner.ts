import { randomUUID } from 'node:crypto';
import { FieldPath, FieldValue, Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { addCalendarDays, scheduleDueAt } from '@/lib/recurring/schedule';
import { SaleError } from '@/lib/sales/server';
import { briefingDay, briefingZone, emptyBrief, expenseActivity, expiryActivity, obligations, salesActivity,
  type Edition, type Inbox, type Totals } from '@/lib/reminders/briefing';
import type { Transaction, Expense, Item } from '@/types';

export const briefingId = 'owner-daily';
type Progress = { totals: Totals; phase: number; snapshot: number; cursor: [string, string] | null };
type Job = { owner: string; editions: Edition[]; wakeAt: number; lease?: { id: string; until: number };
  progress?: Progress; failed?: boolean };
const jobRef = (business: DocumentReference) => business.collection('_reminderSchedules').doc(briefingId);
const inactive: Inbox = { enabled: false, editions: [] };
export type Action = 'inbox' | 'enable' | 'disable' | 'read';

export async function briefingSettings(business: DocumentReference, uid: string, action: Action, day?: string, now = Date.now()): Promise<Inbox> {
  const ref = jobRef(business);
  return business.firestore.runTransaction(async tx => {
    const [workspace, snapshot] = await tx.getAll(business, ref);
    if (!workspace.exists || workspace.get('ownerId') !== uid) throw new SaleError(403, 'Owner access required.');
    const job = snapshot.data() as Job | undefined;
    if (action === 'disable') {
      tx.delete(ref);
      return inactive;
    }
    if (!job || job.owner !== uid || !job.wakeAt) {
      if (action !== 'enable') return inactive;
      tx.set(ref, { owner: uid, wakeAt: now, editions: [] });
      return { enabled: true, editions: [], pending: true };
    }
    const editions = job.editions;
    if (action === 'read') {
      const entry = editions.find(e => e.day === day);
      if (!entry) throw new SaleError(404, 'Briefing unavailable.');
      if (!entry.read) {
        entry.read = true;
        tx.update(ref, { editions });
      }
    }
    return { enabled: true, editions, pending: job.wakeAt <= now, failed: !!job.failed };
  });
}

// Each phase selects just its window. The cursor and running totals always commit together.
type Meter = { sourceReads: number };
async function advance(business: DocumentReference, work: Progress, meter?: Meter) {
  const { totals, snapshot, phase, cursor } = work;
  const day = totals.day;
  const key = ['date', 'date', 'dueDate', 'batchExpiry'][phase];
  const start = addCalendarDays(day, phase < 2 ? -8 : phase === 2 ? -30 : 0);
  const end = phase < 2 ? day : addCalendarDays(day, 7);
  const ledger = business.collection('transactions');
  const source = phase === 0 ? ledger.where('type', 'in', ['sale_invoice', 'sales_credit_note'])
    .select('type', 'status', 'date', 'subTotal', 'discountTotal', 'taxAmountTotal', 'grandTotal') :
    phase === 1 ? business.collection('expenses').select('date', 'amount', 'isInventoryLoss', 'paymentMethod') :
    phase === 2 ? ledger.where('type', 'in', ['sale_invoice', 'purchase_invoice'])
      .select('type', 'status', 'dueDate', 'grandTotal', 'amountPaid', 'returnedTotal', 'category', 'purchaseRevision') :
      business.collection('items').select('batchExpiry', 'type', 'currentStock', 'openingStock');
  const order = phase === 0 ? 'desc' : 'asc';
  const size = 300;
  const query = source.where(key, '>=', start).where(key, '<', end).orderBy(key, order)
    .orderBy(FieldPath.documentId(), order).limit(size);
  const readTime = new Timestamp(Math.floor(snapshot / 1000000), (snapshot % 1000000) * 1000);
  const page = await business.firestore.runTransaction(tx => tx.get(cursor ? query.startAfter(...cursor) : query), {
    readOnly: true, readTime,
  });
  // Load lines only for missing subtotals and potential legacy OCR drafts.
  const legacy = phase === 0 ? page.docs.filter(doc => doc.get('subTotal') == null) :
    phase === 2 ? page.docs.filter(doc => {
    const row = doc.data();
    return row.type === 'purchase_invoice' && row.status === 'unpaid' && !row.purchaseRevision &&
      row.category === 'Scanned Receipt' && row.amountPaid === 0;
  }) : [];
  if (meter) meter.sourceReads += page.size + legacy.length;
  const lines = new Map();
  for (let i = 0; i < legacy.length; i += 25) {
    const refs = legacy.slice(i, i + 25).map(doc => doc.ref);
    const receipts = await business.firestore.runTransaction(
      tx => tx.getAll(...refs, { fieldMask: ['items'] }), { readOnly: true, readTime });
    for (const receipt of receipts) lines.set(receipt.id, receipt.get('items'));
  }
  for (const doc of page.docs) {
    const data = doc.data();
    if (lines.has(doc.id)) data.items = lines.get(doc.id);
    if (phase === 0) salesActivity(totals, data as Transaction);
    else if (phase === 1) expenseActivity(totals, data as Expense);
    else if (phase === 2) obligations(totals, data as Transaction);
    else expiryActivity(totals, data as Item);
  }
  const tail = page.docs[size - 1];
  if (tail) work.cursor = [tail.get(key), tail.id];
  else { work.phase++; work.cursor = null; }
}

export async function deliverBriefing(business: DocumentReference, now: number, deadline: number, actor?: string, meter?: Meter) {
  const ref = jobRef(business), db = business.firestore;
  const lease = { id: randomUUID(), until: deadline + 10000 };
  const day = briefingDay(now);
  const work = await db.runTransaction(async tx => {
    const [workspace, saved] = await tx.getAll(business, ref);
    const job = saved.data() as Job | undefined;
    if (actor && workspace.get('ownerId') !== actor) throw new SaleError(403, 'Owner access required.');
    if (!job || !job.wakeAt || job.wakeAt > now) return;
    if (!workspace.exists || workspace.get('ownerId') !== job.owner) { tx.delete(ref); return; }
    if (job.lease && job.lease.until > Date.now()) return;
    tx.update(ref, { lease });
    const snapshot = saved.readTime.seconds * 1000000 + Math.floor(saved.readTime.nanoseconds / 1000);
    return job.progress?.totals.day === day && snapshot - job.progress.snapshot < 3500000000
      ? job.progress : { totals: emptyBrief(day), phase: 0, snapshot, cursor: null };
  });
  if (!work) return { delivered: 0, status: 'disabled' };
  let failed = false;
  try {
    for (let i = 0; i < (actor ? 24 : 240) && work.phase < 4 && Date.now() < deadline; i++) await advance(business, work, meter);
  } catch {
    // Never publish an incomplete snapshot or checkpoint a partially reduced page.
    failed = true;
  }
  return db.runTransaction(async tx => {
    const [workspace, saved] = await tx.getAll(business, ref);
    const job = saved.data() as Job | undefined;
    if (job?.lease?.id !== lease.id) return { delivered: 0, status: 'disabled' };
    if (!workspace.exists || workspace.get('ownerId') !== job.owner) {
      tx.delete(ref);
      return { delivered: 0, status: 'disabled' };
    }
    const release = { lease: FieldValue.delete(), failed };
    if (failed) {
      tx.update(ref, { ...release, wakeAt: now + 15 * 60000 });
      return { delivered: 0, status: 'failed' };
    }
    if (work.phase < 4) {
      tx.update(ref, { ...release, progress: work });
      return { delivered: 0, status: 'pending' };
    }
    const editions = job.editions.slice();
    const duplicate = editions.some(e => e.day === day);
    if (!duplicate) editions.unshift({ ...work.totals, generatedAt: now, read: false });
    tx.update(ref, { ...release, editions: editions.slice(0, 7), progress: FieldValue.delete(),
      wakeAt: scheduleDueAt(addCalendarDays(day, 1), briefingZone) });
    return { delivered: duplicate ? 0 : 1, status: 'completed' };
  });
}
