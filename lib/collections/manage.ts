import { FieldPath, type DocumentReference, type Firestore, type Transaction as Tx } from 'firebase-admin/firestore';
import type { Transaction } from '@/types';
import { prepareSalesIndex, salesIndexRef } from '@/lib/sales/salesIndex';
import { requireLedgerAccess, SaleError } from '@/lib/sales/server';
import { invoiceBalanceDue } from '@/lib/sales/payment';
import { returnCalendarDay } from '@/lib/transactions/returns';
import { draft, priority, type Bill, type Entry, type RequestData } from '@/lib/collections/model';

const logs = 'collection_followups';
const fields = ['type', 'status', 'number', 'partyName', 'dueDate', 'grandTotal', 'amountPaid', 'returnedTotal'];

// Upgrade only outstanding projections. Financial writers maintain the key atomically
// if an invoice moves behind the cursor during the migration.
async function backfill(tx: Tx, business: DocumentReference, marker: DocumentReference, state?: FirebaseFirestore.DocumentData) {
  let open = business.collection('_salesIndex').where('due', '>', 0).orderBy('due').orderBy(FieldPath.documentId()).limit(100).select('due', 'collect');
  if (state?.id) open = open.startAfter(state.due, state.id);
  const docs = (await tx.get(open)).docs;
  // A restored workspace can have saved contacts but no derived sales index.
  // New workspaces already have keys and normally need no invoice reads here.
  const restored = state?.restored ?? (docs.length > 0 && !(await tx.get(business.collection(logs).select().limit(1))).empty);
  const missing = restored ? docs : docs.filter(doc => doc.get('collect') === undefined);
  if (missing.length) {
    const invoices = await tx.getAll(...missing.map(d => business.collection('transactions').doc(d.id)), { fieldMask: fields });
    const actions = restored ? await tx.getAll(...missing.map(d => business.collection(logs).doc(d.id)), { fieldMask: ['latest'] }) : [];
    missing.forEach((doc, i) => {
      const row = invoices[i].data() as Transaction | undefined;
      if (row) tx.update(doc.ref, { ...priority(row, actions[i]?.get('latest') ?? null),
        'preview.number': row.number || doc.id, 'preview.partyName': row.partyName || 'Walk-in' });
    });
  }
  const last = docs.at(-1);
  tx.set(marker, docs.length < 100 ? { ready: true } : { restored, id: last!.id, due: last!.get('due') });
}

export async function collections(db: Firestore, uid: string, input: RequestData) {
  const business = db.collection('businesses').doc(input.businessId);
  const deadline = Date.now() + 8000;
  // Commit short, resumable batches without a browser round trip for each one.
  for (let pass = 0; ; pass++) {
    const result = await db.runTransaction(async tx => {
      await requireLedgerAccess(tx, business, uid, 'sales', input.action === 'list' ? 'view' : 'edit');
      const today = returnCalendarDay();
      if (input.action === 'list') {
        const marker = business.collection('_salesTotals').doc('collections');
        const state = (await tx.get(marker)).data();
        if (!state?.ready) {
          const progress = (await tx.get(business.collection('_salesTotals').doc('progress'))).data();
          if (progress?.version !== 2 || !progress.ready || !progress.numbersReserved) await prepareSalesIndex(tx, business);
          else await backfill(tx, business, marker, state);
          return { indexing: true };
        }
        const key = input.filter === 'promises' ? 'promiseKey' : 'collect';
        let list = business.collection('_salesIndex').orderBy(key).orderBy(FieldPath.documentId());
        if (input.filter !== 'later' && input.filter !== 'undated') list = list.where(key, '>', '');
        if (input.filter === 'ready') list = list.where(key, '<', today + ';');
        if (input.filter === 'later') list = list.where(key, '>', today + ';').where(key, '<', 'undated');
        if (input.filter === 'undated') list = list.where(key, '>=', 'undated');
        if (input.after) list = list.startAfter(input.after.key, input.after.id);
        const page = await tx.get(list.limit(21).select(key, 'preview', 'due', 'dueDay', 'follow'));
        const docs = page.docs.slice(0, 20);
        const rows = docs.map(doc => ({
          id: doc.id, customer: doc.get('preview.partyName') || 'Walk-in', number: doc.get('preview.number') || doc.id,
          paise: doc.get('due'), dueDay: doc.get('dueDay'), follow: doc.get('follow') ?? null,
        }));
        const end = docs.at(-1);
        return { today, rows, after: page.size > 20 && end ? { id: end.id, key: end.get(key) } : undefined };
      }

      const log = business.collection(logs).doc(input.invoiceId);
      const index = salesIndexRef(business, input.invoiceId);
      const [invoice, activity, projection, workspace] = await tx.getAll(
        business.collection('transactions').doc(input.invoiceId), log, index, business);
      const row = invoice.data() as Transaction | undefined;
      const follow: Entry | null = activity.get('latest') ?? null;
      const paise = row && Math.round((invoiceBalanceDue(row) ?? 0) * 100);
      const current = row && priority(row, follow);
      if (!row || !current?.collect || !projection.exists || projection.get('due') !== paise ||
          paise !== input.paise || (follow?.version ?? 0) !== input.version) {
        throw new SaleError(409, 'This invoice or follow-up changed. Refresh the queue before continuing.');
      }
      const bill: Bill = { id: invoice.id, number: row.number || invoice.id, customer: row.partyName || 'Walk-in',
        paise, dueDay: current.dueDay, follow };
      const history: Entry[] = activity.get('history') ?? [];
      if (input.action === 'review') return { bill, history, today, message: draft(bill, today, workspace.get('name')) };
      if (input.next < today) throw new SaleError(400, 'Choose today or a later date.');
      const latest = { outcome: input.outcome, next: input.next, at: Date.now(), version: input.version + 1 };
      tx.set(log, { latest, history: [latest, ...history.slice(0, 9)] });
      tx.update(index, priority(row, latest));
      return { saved: true };
    });
    if (!('indexing' in result) || pass >= 9 || Date.now() >= deadline) return result;
  }
}
