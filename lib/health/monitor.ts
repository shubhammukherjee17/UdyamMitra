import { randomUUID } from 'node:crypto';
import { FieldPath, type DocumentReference, type Firestore, type DocumentData, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { SaleError } from '@/lib/sales/server';
import { Reconciliation } from '@/lib/health/reconcile';
import type { Item, Party, Transaction } from '@/types';

const queue = '_financialHealthQueue';
const batchSize = 250;
const reportRef = (business: DocumentReference) => business.collection('_health').doc('latest');
const jobRef = (business: DocumentReference) => business.firestore.collection(queue).doc(business.id);

export async function reconcile(business: DocumentReference, deadline = Date.now() + 45_000) {
  const check = new Reconciliation();
  // One read-only snapshot keeps writes occurring between pages out of this run.
  return business.firestore.runTransaction(async tx => {
    const snapshot = await tx.get(business);
    const pages = async (name: string, fields: string[], visit: (row: DocumentData, id: string) => void) => {
      const query = business.collection(name).orderBy(FieldPath.documentId()).select(...fields).limit(batchSize);
      let cursor = '';
      while (true) {
        if (Date.now() >= deadline) throw new SaleError(503, 'Scan timed out. The last completed report is unchanged.');
        const page = await tx.get(cursor ? query.startAfter(cursor) : query);
        for (const doc of page.docs) visit(doc.data(), doc.id);
        if (page.size < batchSize) break;
        cursor = page.docs[page.size - 1].id;
      }
    };
    const totals = async (sales: boolean) => {
      let ready = false;
      const label = sales ? 'Sales' : 'Purchases';
      await pages(sales ? '_salesTotals' : '_purchaseTotals',
        ['ready', 'version', 'received', 'due', 'sales', 'net', 'tax'], (row, id) => {
          if (id === 'progress') ready = row.ready === true && (!sales || row.version === 2);
          else if (/^all-[0-7]$/.test(id)) {
            check.summary(label + ' due', row.due ?? 0);
            if (sales) check.summary('Sales received', row.received ?? 0);
            else check.summary('Purchases tax', row.tax ?? 0);
          } else if (/^\d{4}-\d{2}-[0-7]$/.test(id)) {
            check.summary(label + ' ' + id.slice(0, 7), (sales ? row.sales : row.net) ?? 0);
          }
        });
      return ready;
    };
    const [salesReady, purchasesReady] = await Promise.all([
      totals(true), totals(false),
      pages('_supplierDues', ['due'], (row, id) => check.summary('Supplier ' + id, row.due)),
      pages('parties', ['name', 'type', 'openingBalance', 'currentBalance'], (row, id) => check.party({ ...row, id } as Party)),
      pages('stock_adjustments', ['type', 'quantity', 'itemId', 'invoiceId'], (row, id) => check.movement({
        type: row.type, quantity: row.quantity, itemId: row.itemId, invoiceId: row.invoiceId,
      }, id)),
    ]);
    await Promise.all([
      pages('items', ['name', 'type', 'openingStock', 'currentStock', 'stockByGodown'], (row, id) => check.item({ ...row, id } as Item)),
      pages('transactions', ['number', 'type', 'date', 'status', 'partyId', 'partyName', 'category', 'items',
        'amountPaid', 'grandTotal', 'returnedTotal', 'stockPosting', 'purchaseRevision', 'subTotal', 'taxAmountTotal',
        'discountTotal', 'returnOfId', 'returnedUnits', 'linkedInvoiceId', 'paymentSource'], (row, id) => check.transaction({ ...row, id } as Transaction)),
    ]);
    return { ...check.finish(salesReady, purchasesReady), asOf: snapshot.readTime.toDate().toISOString() };
  }, { readOnly: true });
}

export type HealthAction = 'status' | 'run' | 'enable' | 'disable';

export async function monitor(business: DocumentReference, uid: string, action: HealthAction, scheduled = false) {
  const job = jobRef(business), latest = reportRef(business);
  const db = business.firestore;
  const lease = randomUUID();
  const start = await db.runTransaction(async tx => {
    const [workspace, state, task] = await tx.getAll(business, latest, job);
    if (scheduled && (!task.exists || task.get('owner') !== uid || task.get('due') > Date.now())) return null;
    if (!workspace.exists || workspace.get('ownerId') !== uid) {
      if (scheduled) { tx.delete(job); return null; }
      throw new SaleError(403, 'Only the workspace owner can access financial health.');
    }
    const running = state.get('until') > Date.now();
    const enabled = task.exists && task.get('owner') === uid;
    const status = { enabled, running, failed: Boolean(state.get('failed') || (state.get('lease') && !running)),
      reviews: state.get('reviews') ?? {}, report: state.get('report') ?? null };
    if (action === 'status') return status;
    if (action !== 'run') {
      if (action === 'enable') tx.set(job, { owner: uid, due: Date.now() });
      else tx.delete(job);
      return { ...status, enabled: action === 'enable' };
    }
    if (running) {
      if (scheduled) return null;
      throw new SaleError(409, 'A scan is already running. Refresh in a minute.');
    }
    tx.set(latest, { lease, until: Date.now() + 65_000, failed: false }, { merge: true });
    return status;
  });
  if (!start || action !== 'run') return start;
  let report;
  try {
    report = await reconcile(business);
  } catch (error) {
    await db.runTransaction(async tx => {
      const [state, task] = await tx.getAll(latest, job);
      if (state.get('lease') !== lease) return;
      tx.update(latest, { failed: true, lease: null, until: 0 });
      if (scheduled && task.get('owner') === uid) tx.update(job, { due: Date.now() + 3600000 });
    });
    throw error;
  }
  return db.runTransaction(async tx => {
    const [workspace, state, task] = await tx.getAll(business, latest, job);
    if (workspace.get('ownerId') !== uid || state.get('lease') !== lease) throw new SaleError(409, 'The workspace changed. Reload to try again.');
    tx.set(latest, { report, failed: false });
    const enabled = task.get('owner') === uid;
    if (enabled && scheduled) tx.update(job, { due: Date.now() + 22 * 3600000 });
    return { enabled, running: false, failed: false, report };
  });
}

export async function runHealthQueue(db: Firestore) {
  const stop = Date.now() + 8000;
  const result = { completed: 0, failed: 0, skipped: 0 };
  const due = db.collection(queue).where('due', '<=', Date.now()).orderBy('due').limit(4);
  let cursor: QueryDocumentSnapshot | undefined;
  do {
    const jobs = await (cursor ? due.startAfter(cursor) : due).get();
    if (jobs.empty) break;
    await Promise.all(jobs.docs.map(async job => {
      try {
        const status = await monitor(db.collection('businesses').doc(job.id), job.get('owner'), 'run', true);
        if (status) result.completed++;
        else result.skipped++;
      } catch { result.failed++; }
    }));
    if (jobs.size < 4) break;
    cursor = jobs.docs[jobs.size - 1];
  } while (Date.now() < stop);
  return result;
}
