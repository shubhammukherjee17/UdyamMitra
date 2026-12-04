import { createHash } from 'node:crypto';
import { FieldValue, type DocumentReference, type Firestore, type Transaction as FirestoreTransaction } from 'firebase-admin/firestore';
import type { Expense, Transaction } from '@/types';
import { recordScheduledExpense } from '@/lib/expenses/post';
import { expenseRequest } from '@/lib/expenses/request';
import { isPostedTransaction } from '@/lib/parties/ledger';
import { invoiceLine, invoiceTotals, saleRequest } from '@/lib/sales/invoice';
import { saveInvoice } from '@/lib/sales/saveInvoice';
import { requireLedgerEdit, SaleError } from '@/lib/sales/server';
import {
  addCalendarDays, calendarDaysBetween, followingDate, scheduleDay, scheduleDueAt,
  type ExpenseTemplate, type InvoiceTemplate, type RecurringKind, type RecurringRequest, type RecurringSchedule,
} from '@/lib/recurring/schedule';

const schedules = 'recurring_schedules';
const retryMs = 60 * 60 * 1000;
const periodsPerRun = 4;
type Schedule = Omit<RecurringSchedule, 'id' | 'kind'> & { createdBy: string; signature: string }
  & ({ kind: 'sales'; template: InvoiceTemplate } | { kind: 'expenses'; template: ExpenseTemplate });
type Scope = { kind: RecurringKind; uid: string };

function occurrenceId(schedulePath: string, date: string) {
  const hash = createHash('sha256').update(`udyammitra:recurring:${schedulePath}:${date}`).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

function scheduledInvoice(businessId: string, ref: DocumentReference, date: string, template: InvoiceTemplate) {
  const requestId = occurrenceId(ref.path, date);
  const number = 'R-' + BigInt(`0x${requestId.replaceAll('-', '')}`).toString(36).slice(-14).toUpperCase();
  const { dueDays, ...fields } = template;
  const result = saleRequest.safeParse({
    ...fields, businessId, requestId, date, number, amountPaid: 0,
    ...(dueDays !== undefined ? { dueDate: addCalendarDays(date, dueDays) } : {}),
  });
  if (!result.success) throw new SaleError(409, 'The saved invoice template has invalid values.');
  return result.data;
}

function scheduledExpense(businessId: string, ref: DocumentReference, date: string, template: ExpenseTemplate) {
  const result = expenseRequest.safeParse({ ...template, businessId, date, action: 'record', requestId: occurrenceId(ref.path, date) });
  if (!result.success || result.data.action !== 'record') throw new SaleError(409, 'The saved expense template has invalid values.');
  return result.data;
}

async function readTemplate(tx: FirestoreTransaction, business: DocumentReference, ref: DocumentReference, input: Extract<RecurringRequest, { action: 'create' }>) {
  if (input.kind === 'sales') {
    const data = await tx.get(business.collection('transactions').doc(input.sourceId));
    const source = { ...data.data(), id: data.id } as Transaction;
    if (source.type !== 'sale_invoice' || !isPostedTransaction(source) || !Array.isArray(source.items)) {
      throw new SaleError(409, 'Choose a posted sales invoice as the template.');
    }
    const dueDays = source.dueDate ? calendarDaysBetween(source.date?.slice(0, 10), source.dueDate.slice(0, 10)) : NaN;
    const template: InvoiceTemplate = {
      partyId: source.partyId,
      items: source.items.map(({ itemId, quantity, rate, discount, taxRate }) => ({ itemId, quantity, rate, discount, taxRate })),
      ...(source.partyId === 'walk-in' ? { customerName: source.partyName || 'Walk-in Customer',
        customerPhone: source.customerPhone ?? '', customerAddress: source.customerAddress ?? '' } : {}),
      ...(Number.isSafeInteger(dueDays) && dueDays >= 0 ? { dueDays } : {}),
    };
    const parsed = scheduledInvoice(business.id, ref, input.startDate, template);
    try {
      invoiceTotals(parsed.items.map(invoiceLine));
    } catch {
      throw new SaleError(409, 'The original invoice has item amounts that cannot be reused.');
    }
    return { kind: 'sales' as const, template };
  }

  const source = (await tx.get(business.collection('expenses').doc(input.sourceId))).data() as Expense | undefined;
  if (!source || source.isInventoryLoss || !['cash', 'bank', 'upi', 'card'].includes(source.paymentMethod)) {
    throw new SaleError(409, 'Choose a posted expense with a supported payment method.');
  }
  const template: ExpenseTemplate = {
    amount: source.amount, categoryId: source.categoryId, notes: source.notes ?? '', paymentMethod: source.paymentMethod as ExpenseTemplate['paymentMethod'],
  };
  scheduledExpense(business.id, ref, input.startDate, template);
  return { kind: 'expenses' as const, template };
}

export async function manageRecurringSchedule(db: Firestore, uid: string, input: RecurringRequest, now = Date.now()) {
  const business = db.collection('businesses').doc(input.businessId);
  const ref = business.collection(schedules).doc(input.scheduleId);
  if (input.action === 'run') return runDuePeriods(db, ref, now, { uid, kind: input.kind });
  return db.runTransaction(async tx => {
    await requireLedgerEdit(tx, business, uid, input.kind);
    const saved = (await tx.get(ref)).data() as Schedule | undefined;
    if (input.action === 'cancel') {
      if (saved?.kind !== input.kind) throw new SaleError(404, 'Recurring schedule not found.');
      if (saved.status === 'active') tx.update(ref, { status: 'cancelled', nextRunAt: FieldValue.delete(),
        cancelledAt: new Date(now).toISOString(), cancelledBy: uid });
      return { scheduleId: ref.id };
    }
    const signature = createHash('sha256').update(JSON.stringify({ uid, ...input })).digest('hex');
    if (saved) {
      if (saved.signature !== signature) throw new SaleError(409, 'This schedule request was already used.');
      return { scheduleId: ref.id };
    }
    if (input.startDate < scheduleDay(now, input.timeZone)) {
      throw new SaleError(400, 'Choose today or a future start date in the schedule time zone.');
    }
    const template = await readTemplate(tx, business, ref, input);
    const record: Schedule = {
      ...template, label: input.label, sourceId: input.sourceId, timeZone: input.timeZone, frequency: input.frequency,
      startDate: input.startDate, nextDate: input.startDate, nextRunAt: scheduleDueAt(input.startDate, input.timeZone),
      createdBy: uid, signature, status: 'active',
    };
    tx.create(ref, record);
    return { scheduleId: ref.id };
  });
}

async function runDuePeriods(db: Firestore, ref: DocumentReference, now: number, actor?: Scope, deadline = Infinity) {
  const business = ref.parent.parent;
  if (!business || business.parent.path !== 'businesses') throw new SaleError(404, 'Recurring schedule not found.');
  let generated = 0;
  for (let attempt = 0; attempt < periodsPerRun && Date.now() < deadline; attempt++) {
    let dueDate: string | undefined;
    try {
      const posted = await db.runTransaction(async tx => {
        dueDate = undefined;
        if (actor) await requireLedgerEdit(tx, business, actor.uid, actor.kind);
        const schedule = (await tx.get(ref)).data() as Schedule | undefined;
        if (!schedule || (actor && schedule.kind !== actor.kind)) {
          if (actor) throw new SaleError(404, 'Recurring schedule not found.');
          return false;
        }
        if (schedule.status !== 'active' || (!actor && schedule.nextRunAt !== undefined && schedule.nextRunAt > now) ||
          schedule.nextDate > scheduleDay(now, schedule.timeZone)) return false;
        dueDate = schedule.nextDate;
        const date = schedule.nextDate;
        const nextDate = followingDate(date, schedule.startDate, schedule.frequency);
        const updates = { nextDate, nextRunAt: scheduleDueAt(nextDate, schedule.timeZone), lastError: FieldValue.delete() };
        if (schedule.kind === 'sales') {
          const { invoice } = await saveInvoice(db, schedule.createdBy, scheduledInvoice(business.id, ref, date, schedule.template), { tx, scheduleId: ref.id });
          tx.update(ref, { ...updates, lastRun: { date, recordId: invoice.id, number: invoice.number } });
        } else {
          const { expense } = await recordScheduledExpense(db, schedule.createdBy, scheduledExpense(business.id, ref, date, schedule.template), tx, ref.id);
          tx.update(ref, { ...updates, lastRun: { date, recordId: expense.id } });
        }
        return true;
      });
      if (!posted) break;
      generated++;
    } catch (error) {
      if (!dueDate) throw error;
      const message = error instanceof SaleError ? error.message : 'Could not post the scheduled record. Try again.';
      await db.runTransaction(async tx => {
        const latest = (await tx.get(ref)).data() as Schedule | undefined;
        if (latest?.status === 'active' && latest.nextDate === dueDate) {
          tx.update(ref, { lastError: message, nextRunAt: now + retryMs });
        }
      });
      if (!(error instanceof SaleError)) console.error('Recurring record posting failed:', error);
      return { generated, failure: message };
    }
  }
  return { generated };
}

export async function runRecurringQueue(db: Firestore, now = Date.now()) {
  const due = db.collectionGroup(schedules).where('nextRunAt', '<=', now).orderBy('nextRunAt');
  const deadline = Date.now() + 40_000;
  const batchSize = 4;
  let page = await due.limit(batchSize).get();
  let checked = 0;
  let generated = 0;
  let failed = 0;
  while (page.size && Date.now() < deadline) {
    checked += page.size;
    const results = await Promise.allSettled(page.docs.map(doc => runDuePeriods(db, doc.ref, now, undefined, deadline)));
    for (const result of results) {
      if (result.status === 'fulfilled') {
        generated += result.value.generated;
        if (result.value.failure) failed++;
      } else {
        failed++;
        console.error('Recurring schedule could not run:', result.reason);
      }
    }
    if (page.size < batchSize || Date.now() >= deadline) break;
    page = await due.startAfter(page.docs[page.size - 1]).limit(batchSize).get();
  }
  return { checked, generated, failed };
}
