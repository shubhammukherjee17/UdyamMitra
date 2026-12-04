'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { collection, getDocsFromServer, query, where } from 'firebase/firestore';
import Link from 'next/link';
import { useAuth, usePermission } from '@/hooks/useAuth';
import { auth, db } from '@/lib/firebase/config';
import { isPostedTransaction } from '@/lib/parties/ledger';
import { type RecurringFrequency, type RecurringKind, type RecurringRequest, type RecurringSchedule } from '@/lib/recurring/schedule';
import { workspaceRevision } from '@/lib/workspace/revision';
import { useExpenseStore } from '@/store/useExpenseStore';
import { useTransactionStore } from '@/store/useTransactionStore';

type LocalRequest<T = RecurringRequest> = T extends RecurringRequest ? Omit<T, 'businessId' | 'kind'> : never;
const field = 'rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-white';
const panel = 'space-y-4 rounded-xl border border-zinc-800 bg-[#141414] p-5';
const action = 'rounded-lg bg-emerald-500 px-3 py-2 font-semibold text-black disabled:opacity-50';
const defensiveAction = 'rounded-lg border border-zinc-700 px-3 py-2 text-zinc-200 hover:bg-zinc-800 disabled:opacity-50';

export function RecurringSchedules({ kind }: { kind: RecurringKind }) {
  const { businessId } = useAuth();
  if (!businessId) return <p className="p-8 text-zinc-400">Open a workspace to view recurring schedules.</p>;
  return <ScheduleList key={JSON.stringify([businessId, kind])} businessId={businessId} kind={kind} />;
}

function ScheduleList({ businessId, kind }: { businessId: string; kind: RecurringKind }) {
  const sales = kind === 'sales';
  const canEdit = usePermission(kind, 'edit');
  const { transactions, fetchTransactions } = useTransactionStore();
  const { expenses, fetchData: fetchExpenses, businessId: expenseBusiness } = useExpenseStore();
  const [revision, setRevision] = useState(0);
  const [schedules, setSchedules] = useState<RecurringSchedule[]>();
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const createAttempt = useRef<{ signature: string; id: string } | undefined>(undefined);
  const form = useRef<HTMLFormElement>(null);
  const sources = sales ? transactions.filter(row => row.type === 'sale_invoice' && isPostedTransaction(row))
    .map(row => ({ id: row.id, label: `${row.number} · ${row.partyName}` }))
    : expenses.filter(row => !row.isInventoryLoss && ['cash', 'bank', 'upi', 'card'].includes(row.paymentMethod))
      .map(row => ({ id: row.id, label: `${row.categoryName} · ${row.date.slice(0, 10)} · ₹${row.amount}${row.notes ? ` · ${row.notes.slice(0, 50)}` : ''}` }));

  useEffect(() => {
    if (!sales && canEdit && expenseBusiness === businessId) void fetchExpenses();
  }, [sales, canEdit, businessId, expenseBusiness, fetchExpenses]);

  useEffect(() => {
    const isCurrent = workspaceRevision.capture();
    let live = true;
    const ref = collection(db, 'businesses', businessId, 'recurring_schedules');
    void getDocsFromServer(query(ref, where('kind', '==', kind))).then(result => {
      if (live && isCurrent()) setSchedules(result.docs.map(row => ({ ...row.data(), id: row.id } as RecurringSchedule))
        .sort((a, b) => a.status.localeCompare(b.status) || a.nextDate.localeCompare(b.nextDate) || a.label.localeCompare(b.label)));
    }).catch(() => {
      if (live && isCurrent()) setLoadError('Could not load recurring schedules.');
    });
    return () => { live = false; };
  }, [businessId, kind, revision]);

  async function post(input: LocalRequest) {
    const user = auth.currentUser;
    if (!canEdit || !user || busy.current) return;
    const current = workspaceRevision.capture();
    const isCurrent = () => current() && auth.currentUser === user;
    busy.current = true;
    setPending(true);
    setError('');
    setFeedback('');
    try {
      const token = await user.getIdToken();
      if (!isCurrent()) return;
      const response = await fetch('/api/recurring', {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...input, kind, businessId }),
      });
      const result = await response.json().catch(() => null) as { generated?: number; failure?: string; error?: string } | null;
      if (!isCurrent()) return;
      if (!response.ok || !result) throw new Error(result?.error ?? 'Could not update the schedule.');
      if (input.action === 'create') {
        createAttempt.current = undefined;
        form.current?.reset();
        setFeedback('Recurring schedule created.');
      } else if (input.action === 'cancel') {
        setFeedback('Recurring schedule cancelled.');
      } else {
        if (result.generated) {
          setFeedback(`Generated ${result.generated} ${result.generated === 1 ? 'record' : 'records'}.`);
          if (sales) void fetchTransactions();
          else void fetchExpenses();
        } else if (!result.failure) setFeedback('No periods are due.');
        if (result.failure) setError(result.failure);
      }
      setLoadError('');
      setRevision(old => old + 1);
    } catch (failure) {
      if (isCurrent()) setError(failure instanceof Error ? failure.message : 'Could not update the schedule.');
    } finally {
      busy.current = false;
      if (isCurrent()) setPending(false);
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const input = {
      sourceId: String(fields.get('sourceId') ?? ''), label: String(fields.get('label') ?? ''),
      startDate: String(fields.get('startDate') ?? ''), frequency: String(fields.get('frequency') ?? '') as RecurringFrequency,
      timeZone: String(fields.get('timeZone') ?? ''),
    };
    const signature = JSON.stringify(input);
    if (createAttempt.current?.signature !== signature) createAttempt.current = { signature, id: crypto.randomUUID() };
    void post({ action: 'create', scheduleId: createAttempt.current.id, ...input });
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12 text-sm text-zinc-300">
      <Link href={sales ? '/sales' : '/expenses'} className="text-emerald-400 hover:underline">{sales ? 'Back to Sales' : 'Back to Expenses'}</Link>
      <h1 className="text-2xl font-semibold text-white">{sales ? 'Recurring Invoices' : 'Recurring Expenses'}</h1>
      {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-red-300">{error}</p>}
      {feedback && <p role="status" className="text-emerald-300">{feedback}</p>}
      {canEdit && (
        <form className={panel} ref={form} onSubmit={create}>
          <h2 className="text-base font-semibold text-white">Create a Schedule</h2>
          <p>Choose a posted {sales ? 'invoice' : 'expense'} to copy. The first new record uses the start date you choose.</p>
          <fieldset className="grid gap-3 md:grid-cols-2" disabled={pending}>
            <label className="grid gap-1">Schedule name<input name="label" required maxLength={100} className={field} /></label>
            <label className="grid gap-1">{sales ? 'Invoice template' : 'Expense template'}
              <select name="sourceId" required className={field} defaultValue="">
                <option value="">Choose a posted {sales ? 'invoice' : 'expense'}</option>
                {sources.map(source => <option key={source.id} value={source.id}>{source.label}</option>)}
              </select>
            </label>
            <label className="grid gap-1">Start date<input name="startDate" type="date" required className={`${field} [color-scheme:dark]`} /></label>
            <label className="grid gap-1">Repeat<select name="frequency" defaultValue="monthly" className={field}><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
            <label className="grid gap-1 md:col-span-2">Time zone<input name="timeZone" required defaultValue="Asia/Kolkata" maxLength={100} className={field} /></label>
          </fieldset>
          <button type="submit" disabled={pending || !sources.length} className={action}>Create Schedule</button>
        </form>
      )}
      {loadError ? <p role="alert">{loadError} <button type="button" className="text-emerald-400 underline" onClick={() => { setLoadError(''); setRevision(old => old + 1); }}>Try again</button></p>
        : !schedules ? <p>Loading schedules…</p> : !schedules.length ? <p>No recurring schedules yet.</p> : (
          <ul className="space-y-3">
            {schedules.map(schedule => (
              <li key={schedule.id} className={panel}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-white">{schedule.label}</h2>
                    <p className="capitalize">{schedule.status} · {schedule.frequency} · {schedule.timeZone}</p>
                  </div>
                  {canEdit && schedule.status === 'active' && <div className="flex flex-wrap gap-2">
                    <button type="button" disabled={pending} className={action} onClick={() => void post({ action: 'run', scheduleId: schedule.id })}>Run Due Now</button>
                    <button type="button" disabled={pending} className={defensiveAction} onClick={() => {
                      if (confirm('Cancel future occurrences for this schedule?')) void post({ action: 'cancel', scheduleId: schedule.id });
                    }}>Cancel Schedule</button>
                  </div>}
                </div>
                {schedule.status === 'active' && <p>Next period · {schedule.nextDate}</p>}
                {schedule.lastRun && <p>Last generated · {schedule.lastRun.date} {sales &&
                  <Link href={`/sales/${encodeURIComponent(schedule.lastRun.recordId)}`} className="text-emerald-400 hover:underline">{schedule.lastRun.number ?? 'View invoice'}</Link>}</p>}
                {schedule.status === 'active' && schedule.lastError && <p className="text-amber-300">Last run · {schedule.lastError}</p>}
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}
