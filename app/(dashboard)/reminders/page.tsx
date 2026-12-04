'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useAuth, usePermission } from '@/hooks/useAuth';
import { auth } from '@/lib/firebase/config';
import { type ReminderAlert, type ReminderPreferences, type ReminderRequest, type ReminderScan } from '@/lib/reminders/model';
import { workspaceRevision } from '@/lib/workspace/revision';

type ReminderPage = { owner: boolean; alerts: ReminderAlert[]; next: string | null; preferences?: ReminderPreferences; history?: ReminderScan[] };
type ActionResult = { status?: 'completed' | 'pending' | 'failed' | 'disabled'; delivered?: number };
const button = 'rounded-lg border border-zinc-700 px-3 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50';
const field = 'rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-white';
const panel = 'space-y-4 rounded-xl border border-white/10 bg-[#141414] p-5';

async function reminderFetch<T>(value: URLSearchParams | ReminderRequest, signal?: AbortSignal): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to access reminders.');
  const read = value instanceof URLSearchParams;
  const token = await user.getIdToken();
  const result = await fetch(read ? `/api/reminders?${value}` : '/api/reminders', {
    method: read ? 'GET' : 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: read ? undefined : JSON.stringify(value),
    signal,
  });
  const body = await result.json();
  if (!result.ok) throw new Error(body.error || 'Could not access reminders.');
  return body as T;
}

function Time({ instant }: { instant: number }) {
  return <time dateTime={new Date(instant).toISOString()}>{new Date(instant).toLocaleString()}</time>;
}

export default function RemindersPage() {
  const { businessId, isOwner } = useAuth();
  const sales = usePermission('sales');
  const inventory = usePermission('inventory');
  const canView = isOwner || sales || inventory;
  const [data, setData] = useState<ReminderPage>();
  const [cursors, setCursors] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const pending = useRef(false);
  const after = cursors.at(-1);

  useEffect(() => {
    if (!businessId || !canView) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ businessId });
    if (after) params.set('after', after);
    void reminderFetch<ReminderPage>(params, controller.signal).then(page => {
      if (!controller.signal.aborted) setData(page);
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setError(error.message);
    });
    return () => controller.abort();
  }, [businessId, canView, after, revision]);

  function reload() {
    setError('');
    setCursors([]);
    setRevision(value => value + 1);
  }

  async function action(request: ReminderRequest) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    const isCurrent = workspaceRevision.capture();
    try {
      const result = await reminderFetch<ActionResult>(request);
      if (!isCurrent()) return;
      const count = result.delivered ?? 0;
      setNotice(request.action === 'save' ? 'Reminder settings saved.' :
        result.status === 'disabled' ? 'Enable at least one reminder type first.' :
        result.status === 'failed' ? 'Delivery failed. See Delivery history for details.' :
        result.status === 'pending' ? `${count} new reminders. Run again to continue checking.` :
        `${count} new reminders delivered.`);
      reload();
    } catch (error) {
      if (isCurrent()) setError(error instanceof Error ? error.message : 'Could not update reminders.');
    } finally {
      pending.current = false;
      if (isCurrent()) setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!businessId) return;
    const input = new FormData(event.currentTarget);
    void action({ action: 'save', businessId, preferences: {
      invoices: input.has('invoices'), stock: input.has('stock'),
      leadDays: Number(input.get('leadDays')), timeZone: String(input.get('timeZone')),
    } });
  }

  function changePage(next: string[]) {
    setError('');
    setData(undefined);
    setCursors(next);
  }

  if (!canView || !businessId) return <p className="p-6 text-zinc-400">You do not have access to workspace reminders.</p>;
  const preferences = data?.preferences;

  return (
    <main className="mx-auto max-w-5xl space-y-5 pb-12 pt-4 text-zinc-200">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold text-white">Scheduled reminders</h1>
        <button type="button" className={button} disabled={busy} onClick={reload}>Refresh</button>
      </div>
      {preferences && <section className={panel}>
        <h2 className="text-lg font-semibold text-white">Workspace settings</h2>
        <form className="space-y-3" key={JSON.stringify(preferences)} onSubmit={save}>
          <fieldset disabled={busy} className="space-y-3">
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2"><input type="checkbox" name="invoices" defaultChecked={preferences.invoices} /> Invoice due and overdue</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="stock" defaultChecked={preferences.stock} /> Low stock</label>
            </div>
            <div className="flex flex-wrap gap-3">
              <label className="flex flex-col gap-1 text-sm">Days before invoice due date
                <input type="number" name="leadDays" min="0" max="30" required defaultValue={preferences.leadDays} className={field} />
              </label>
              <label className="flex flex-col gap-1 text-sm">Time zone
                <input name="timeZone" maxLength={100} required defaultValue={preferences.timeZone} className={field} />
              </label>
            </div>
            <button type="submit" className={button}>Save settings</button>
          </fieldset>
        </form>
        <button type="button" className={button} disabled={busy || !(preferences.invoices || preferences.stock)}
          onClick={() => void action({ action: 'run', businessId })}>Check now</button>
      </section>}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {notice && <p role="status" className="text-sm text-emerald-300">{notice}</p>}
      <section className={panel} aria-label="Reminder inbox">
        <h2 className="text-lg font-semibold text-white">Reminder inbox</h2>
        {!data && !error && <p role="status">Loading reminders…</p>}
        {data?.alerts.length === 0 && <p className="text-zinc-400">No reminders on this page.</p>}
        {!!data?.alerts.length && <ul className="divide-y divide-white/10">{data.alerts.map(alert => <li key={alert.id} className="space-y-1 py-3">
          <Link className="font-semibold text-emerald-300 underline"
            href={`/${alert.kind === 'sales' ? 'sales' : 'inventory'}/${encodeURIComponent(alert.sourceId)}`}>{alert.title}</Link>
          <p className="text-sm text-zinc-300">{alert.detail}</p>
          <p className="text-xs text-zinc-400"><Time instant={alert.deliveredAt} /></p>
        </li>)}</ul>}
        <div className="flex gap-2">
          {!!cursors.length && <button type="button" className={button} onClick={() => changePage(cursors.slice(0, -1))}>Previous page</button>}
          {data?.next && <button type="button" className={button} onClick={() => changePage([...cursors, data.next!])}>Next page</button>}
        </div>
      </section>
      {data?.history && <section className={panel} aria-label="Delivery history">
        <h2 className="text-lg font-semibold text-white">Delivery history</h2>
        {data.history.length === 0 && <p className="text-zinc-400">No reminder checks have run yet.</p>}
        <ul className="divide-y divide-white/10">{data.history.map(row => <li key={row.id} className="space-y-1 py-2 text-sm">
          <div className="flex flex-wrap items-center gap-2"><span className="capitalize">{row.status}</span> · {row.delivered} delivered · <Time instant={row.finishedAt} /></div>
          {row.message && <p className="text-red-300">{row.message}</p>}
        </li>)}</ul>
      </section>}
    </main>
  );
}
