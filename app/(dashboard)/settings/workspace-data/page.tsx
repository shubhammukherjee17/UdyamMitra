'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { auth } from '@/lib/firebase/config';
import { archiveLimit, type ExportRequest, type ExportStatus } from '@/lib/workspace/exportModel';
import { workspaceRevision } from '@/lib/workspace/revision';
import { RecoveryVault } from '@/components/RecoveryVault';

const panel = 'space-y-4 rounded-xl border border-white/10 bg-[#141414] p-5';
const button = 'rounded-lg border border-zinc-700 px-3 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50';

async function request(query: URLSearchParams, body?: File | ExportRequest, signal?: AbortSignal) {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to manage workspace data.');
  const response = await fetch(`/api/workspace-data?${query}`, {
    method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${await user.getIdToken()}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body instanceof File ? body : body ? JSON.stringify(body) : undefined, signal,
  });
  if (!response.ok) {
    const failure = await response.json().catch(() => null);
    throw new Error(failure?.error ?? 'The workspace data request failed. Try again.');
  }
  return response;
}

async function saveFile(response: Response, name: string) {
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function WorkspaceDataPage() {
  const { businessId, isOwner } = useAuth();
  const [status, setStatus] = useState<ExportStatus>();
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const pending = useRef(false);
  const restoreId = useRef<string | null>(null);

  useEffect(() => {
    if (!businessId || !isOwner) return;
    const controller = new AbortController();
    void request(new URLSearchParams({ businessId }), undefined, controller.signal).then(response => response.json()).then(data => {
      if (!controller.signal.aborted) setStatus(data);
    }).catch((failure: Error) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [businessId, isOwner, revision]);

  async function perform(operation: (isCurrent: () => boolean) => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    const isCurrent = workspaceRevision.capture();
    try {
      await operation(isCurrent);
    } catch (failure) {
      if (isCurrent()) setError(failure instanceof Error ? failure.message : 'The workspace data request failed.');
    } finally {
      pending.current = false;
      if (isCurrent()) setBusy(false);
    }
  }

  function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!businessId) return;
    const form = new FormData(event.currentTarget);
    void perform(async isCurrent => {
      await request(new URLSearchParams(), { action: 'save', businessId, enabled: form.has('enabled'), timeZone: String(form.get('timeZone')) });
      if (!isCurrent()) return;
      setNotice('Export schedule saved.');
      setRevision(value => value + 1);
    });
  }

  function generate() {
    if (!businessId) return;
    void perform(async isCurrent => {
      const result = await (await request(new URLSearchParams(), { action: 'run', businessId })).json();
      if (!isCurrent()) return;
      if (result.status === 'failed') setError('The workbook could not be generated. See the export status.');
      else setNotice(result.status === 'created' ? `Workbook generated for ${result.period}.` : 'No closed month is due for export.');
      setRevision(value => value + 1);
    });
  }

  function download(action: 'backup' | 'workbook', period?: string) {
    if (!businessId) return;
    void perform(async isCurrent => {
      const response = await request(new URLSearchParams({ businessId, action, ...(period ? { period } : {}) }));
      if (isCurrent()) await saveFile(response, period ? `accountant-${period}.xlsx` : `udyammitra-${businessId}-backup.json`);
    });
  }

  function restore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    void perform(async isCurrent => {
      if (file.size > archiveLimit) throw new Error('Choose a backup file of up to 4 MiB.');
      restoreId.current ??= crypto.randomUUID();
      await request(new URLSearchParams({ action: 'restore', requestId: restoreId.current }), file);
      if (isCurrent()) window.location.assign('/dashboard');
    });
  }

  if (!isOwner || !businessId) return <p className="p-6 text-zinc-400">Only the workspace owner can manage exports and backups.</p>;

  return <main className="mx-auto max-w-4xl space-y-5 pb-12 pt-4 text-zinc-200">
    <Link href="/settings" className="text-sm text-emerald-300 underline">Back to settings</Link>
    <h1 className="text-3xl font-semibold text-white">Exports and workspace recovery</h1>
    <RecoveryVault key={businessId} businessId={businessId} />
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-300">{notice}</p>}
    <section className={panel}>
      <h2 className="text-lg font-semibold text-white">Monthly accountant exports</h2>
      <p className="text-sm text-zinc-400">Generate a private Excel workbook after each month closes in the selected time zone.</p>
      {!status && !error && <p role="status">Loading export settings…</p>}
      {status && <>
        <form key={JSON.stringify([status.enabled, status.timeZone])} onSubmit={saveSettings}>
          <fieldset disabled={busy} className="flex flex-wrap items-end gap-3">
            <label className="flex items-center gap-2 py-2"><input name="enabled" type="checkbox" defaultChecked={status.enabled} /> Enable monthly exports</label>
            <label className="flex flex-col gap-1 text-sm">Time zone
              <input name="timeZone" required maxLength={100} defaultValue={status.timeZone}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-white" />
            </label>
            <button type="submit" className={button}>Save export schedule</button>
          </fieldset>
        </form>
        {status.nextPeriod && <p className="text-sm text-zinc-400">Next export month {status.nextPeriod}</p>}
        {status.lastFailure && <p className="text-sm text-red-300">{status.lastFailure}</p>}
        <button type="button" className={button} disabled={busy || !status.enabled} onClick={generate}>Generate due workbook</button>
        {status.exports.length > 0 && <ul className="divide-y divide-white/10">
          {status.exports.map(row => <li key={row.period} className="flex items-center justify-between py-2">
            <span>{row.period}</span>
            <button type="button" disabled={busy} className={button} onClick={() => download('workbook', row.period)}>
              Download {row.period} XLSX
            </button>
          </li>)}
        </ul>}
      </>}
    </section>
    <section className={panel}>
      <h2 className="text-lg font-semibold text-white">Legacy JSON backup</h2>
      <p className="text-sm text-zinc-400">For up to 400 records and a 4 MiB signed file. Use Recovery points for larger or encrypted copies.</p>
      <button type="button" className={button} disabled={busy} onClick={() => download('backup')}>Download workspace backup</button>
    </section>
    <section className={panel}>
      <h2 className="text-lg font-semibold text-white">Restore into a new workspace</h2>
      <p className="text-sm text-zinc-400">The restored copy starts owner-only with scheduled jobs paused. Review it before inviting staff or enabling jobs.</p>
      <form onSubmit={restore} className="space-y-3">
        <label className="flex flex-col gap-1 text-sm">UdyamMitra backup file
          <input type="file" accept=".json,application/json" required disabled={busy} onChange={event => {
            setFile(event.target.files?.[0]);
            restoreId.current = null;
          }} />
        </label>
        <button type="submit" className={button} disabled={busy || !file}>Restore as new workspace</button>
      </form>
    </section>
  </main>;
}
