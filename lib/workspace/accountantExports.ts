import { FieldValue, type DocumentReference, type Firestore } from 'firebase-admin/firestore';
import { scheduleDay, scheduleDueAt } from '@/lib/recurring/schedule';
import { shiftMonth, type ExportRequest, type ExportStatus } from '@/lib/workspace/exportModel';
import { buildAccountantWorkbook } from '@/lib/workspace/exportWorkbook';
import { SaleError } from '@/lib/sales/server';

const scheduleCollection = '_accountantSchedules';
const exportsCollection = 'accountant_exports';
const defaultZone = 'Asia/Kolkata';
const scheduleRef = (workspace: DocumentReference) => workspace.collection(scheduleCollection).doc('monthly');
const lastClosedMonth = (now: number, timeZone: string) => shiftMonth(scheduleDay(now, timeZone).slice(0, 7), -1);
const closesAt = (period: string, timeZone: string) => scheduleDueAt(`${shiftMonth(period, 1)}-01`, timeZone);
type Schedule = { enabled: boolean; timeZone: string; nextPeriod: string; wakeAt?: number; lastFailure?: string };
type Result = { status: 'created' | 'current' | 'disabled' | 'failed'; period?: string };

export async function requireWorkspaceOwner(workspace: DocumentReference, uid: string) {
  const business = await workspace.get();
  if (business.get('ownerId') !== uid) throw new SaleError(403, 'Only the workspace owner can manage exports and backups.');
  return business;
}

export async function getAccountantExports(workspace: DocumentReference, uid: string): Promise<ExportStatus> {
  await requireWorkspaceOwner(workspace, uid);
  const [schedule, history] = await Promise.all([
    scheduleRef(workspace).get(), workspace.collection(exportsCollection).orderBy('period', 'desc').select('createdAt').limit(24).get(),
  ]);
  const settings = schedule.data() as Schedule | undefined;
  return { enabled: settings?.enabled ?? false, timeZone: settings?.timeZone ?? defaultZone, nextPeriod: settings?.nextPeriod,
    lastFailure: settings?.lastFailure, exports: history.docs.map(doc => ({ period: doc.id, createdAt: doc.get('createdAt') as number })) };
}

export async function getAccountantWorkbook(workspace: DocumentReference, uid: string, period: string) {
  await requireWorkspaceOwner(workspace, uid);
  const file = await workspace.collection(exportsCollection).doc(period).get();
  const workbook = file.get('workbook');
  if (!Buffer.isBuffer(workbook)) throw new SaleError(404, 'Workbook not found.');
  return workbook;
}

export async function manageAccountantExports(db: Firestore, uid: string, input: ExportRequest, now = Date.now()) {
  const workspace = db.collection('businesses').doc(input.businessId);
  if (input.action === 'run') return runAccountantExport(workspace, now, uid);
  return db.runTransaction(async tx => {
    const ref = scheduleRef(workspace);
    const [business, existing] = await tx.getAll(workspace, ref);
    if (business.get('ownerId') !== uid) throw new SaleError(403, 'Only the workspace owner can manage exports.');
    const previous = existing.data() as Schedule | undefined;
    const nextPeriod = previous?.nextPeriod ?? lastClosedMonth(now, input.timeZone);
    tx.set(ref, { enabled: input.enabled, timeZone: input.timeZone, nextPeriod,
      wakeAt: input.enabled ? closesAt(nextPeriod, input.timeZone) : FieldValue.delete() }, { merge: true });
    return { enabled: input.enabled, timeZone: input.timeZone, nextPeriod };
  });
}

export async function runAccountantExport(workspace: DocumentReference, now: number, uid?: string): Promise<Result> {
  const ref = scheduleRef(workspace);
  const db = workspace.firestore;
  const [business, snapshot] = await db.getAll(workspace, ref);
  if (uid && business.get('ownerId') !== uid) throw new SaleError(403, 'Only the workspace owner can generate exports.');
  const schedule = snapshot.data() as Schedule | undefined;
  if (!business.exists || !schedule?.enabled) return { status: 'disabled' };
  const { nextPeriod: period, timeZone } = schedule;
  if (period > lastClosedMonth(now, timeZone) || (!uid && (schedule.wakeAt ?? Infinity) > now)) return { status: 'current' };
  const artifact = workspace.collection(exportsCollection).doc(period);
  const stillDue = (latest?: Schedule) => latest?.enabled && latest.nextPeriod === period && latest.timeZone === timeZone;
  try {
    const workbook = (await artifact.get()).exists ? null : await buildAccountantWorkbook(workspace, period, timeZone);
    return await db.runTransaction(async tx => {
      const [currentBusiness, latest, existing] = await tx.getAll(workspace, ref, artifact);
      if (uid && currentBusiness.get('ownerId') !== uid) throw new SaleError(403, 'Only the workspace owner can generate exports.');
      if (!currentBusiness.exists || !stillDue(latest.data() as Schedule | undefined)) return { status: 'current' };
      if (!existing.exists && !workbook) throw new SaleError(409, 'The saved workbook changed. Try again.');
      if (!existing.exists) tx.create(artifact, { period, createdAt: now, workbook });
      const nextPeriod = shiftMonth(period, 1);
      tx.update(ref, { nextPeriod, wakeAt: closesAt(nextPeriod, timeZone), lastFailure: FieldValue.delete() });
      return { status: existing.exists ? 'current' : 'created', period };
    });
  } catch (error) {
    if (error instanceof SaleError && error.status === 403) throw error;
    const message = error instanceof SaleError ? error.message : 'The workbook could not be generated. A later run can retry this month.';
    await db.runTransaction(async tx => {
      const latest = (await tx.get(ref)).data() as Schedule | undefined;
      if (stillDue(latest)) tx.update(ref, { lastFailure: message, wakeAt: now + 60 * 60_000 });
    });
    if (!(error instanceof SaleError)) console.error('Accountant workbook failed:', error);
    return { status: 'failed', period };
  }
}

export async function runAccountantQueue(db: Firestore, now = Date.now()) {
  const query = db.collectionGroup(scheduleCollection).where('wakeAt', '<=', now).orderBy('wakeAt');
  const deadline = Date.now() + 40_000;
  const counts = { checked: 0, created: 0, failed: 0 };
  const size = 3;
  for (let page = await query.limit(size).get(); !page.empty && Date.now() < deadline;) {
    const results = await Promise.allSettled(page.docs.map(doc => {
      const workspace = doc.ref.parent.parent;
      return workspace?.parent.path === 'businesses' ? runAccountantExport(workspace, now) : null;
    }));
    for (const result of results) {
      if (result.status === 'rejected') {
        counts.checked++;
        counts.failed++;
        console.error('Scheduled accountant export failed:', result.reason);
      } else if (result.value) {
        counts.checked++;
        if (result.value.status === 'created') counts.created++;
        if (result.value.status === 'failed') counts.failed++;
      }
    }
    if (page.size < size || Date.now() >= deadline) break;
    page = await query.startAfter(page.docs[page.size - 1]).limit(size).get();
  }
  return counts;
}
