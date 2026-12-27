'use client';

import { useEffect, useRef, useState } from 'react';
import { Archive, ShieldCheck } from 'lucide-react';
import { auth } from '@/lib/firebase/config';
import { workspaceRevision } from '@/lib/workspace/revision';

type Point = {
  id: string; name: string; source: string; count: number; asOf: number; frames: number; bytes: number;
  state: 'saving' | 'ready' | 'importing' | 'deleting'; expired: boolean; automatic: boolean;
  restoring: { id: string; count: number; cancelling: boolean } | null; restored: string | null;
};
type Listing = { enabled: boolean; lastSuccess?: number; failure?: string; rows: Point[]; next: string | null };
const button = 'rounded-lg border border-white/15 px-3 py-2 text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-40';
const primary = 'rounded-lg bg-emerald-400 px-3 py-2 text-sm font-semibold text-black hover:bg-emerald-300 disabled:opacity-40';
async function send(body: object, signal?: AbortSignal) {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to access recovery points.');
  const response = await fetch('/api/recovery', { method: 'POST', signal, body: JSON.stringify(body),
    headers: { Authorization: 'Bearer ' + await user.getIdToken(), 'Content-Type': 'application/json' } });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || 'Connection interrupted. Refresh and resume.');
  return result;
}

// Keep the upload working set to one encoded frame and one input buffer.
async function* frames(file: File) {
  const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      pending += value;
      let split;
      while ((split = pending.indexOf('\n')) !== -1) {
        yield pending.slice(0, split);
        pending = pending.slice(split + 1);
      }
      if (pending.length > 750000) throw new Error('Choose an encrypted .umbackup file.');
    }
    if (pending) yield pending;
  } finally { await reader.cancel(); }
}

export function RecoveryVault({ businessId }: { businessId: string }) {
  const [list, setList] = useState<Listing>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [confirm, setConfirm] = useState<{ point: Point; restore: boolean }>();
  const [file, setFile] = useState<File>();
  const [resume, setResume] = useState('');
  const pause = useRef(false);
  const [pausable, setPausable] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    send({ action: 'list', businessId }, controller.signal).then(setList)
      .catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => { controller.abort(); pause.current = true; };
  }, [businessId]);

  type Step = (body: object) => ReturnType<typeof send>;
  async function perform(work: (step: Step) => Promise<string>, canPause = false) {
    if (pending.current) return;
    pending.current = true;
    pause.current = false;
    const current = workspaceRevision.capture();
    setBusy(true); setPausable(canPause); setError(''); setMessage(''); setConfirm(undefined);
    const step = async (body: object) => {
      if (pause.current || !current()) throw new Error('Paused. Resume from the recovery point below.');
      const data = await send(body);
      if (!current()) throw new Error('Workspace changed.');
      return data;
    };
    try {
      const result = await work(step);
      if (current()) setMessage(result);
    } catch (e) {
      if (current()) { setMessage(''); setError(e instanceof Error ? e.message : 'Refresh and retry.'); }
    } finally {
      if (current()) {
        try { setList(await send({ action: 'list', businessId })); }
        catch { setError('Refresh to check the latest recovery status.'); }
      }
      pending.current = false;
      setPausable(false); setBusy(false);
    }
  }

  function save(prior?: Point) {
    void perform(async step => {
      let point: Point = prior ?? await step({ action: 'start', id: crypto.randomUUID(), businessId });
      while (point.state === 'saving') {
        setMessage('Backing up · ' + point.count.toLocaleString() + ' records saved');
        point = await step({ action: 'advance', id: point.id, index: point.frames });
      }
      return 'Backup complete · ' + point.count.toLocaleString() + ' records';
    }, true);
  }

  function download(point: Point) {
    void perform(async step => {
      const filename = 'udyammitra-' + point.source + '-' + Math.floor(point.asOf) + '.umbackup';
      // Large downloads go straight to disk where the browser supports it.
      const picker = window as Window & { showSaveFilePicker?: (options: { suggestedName: string }) => Promise<FileSystemFileHandle> };
      const stream = point.bytes > 32 * 1024 * 1024 && picker.showSaveFilePicker
        ? await (await picker.showSaveFilePicker({ suggestedName: filename })).createWritable() : null;
      const chunks: Blob[] = [];
      let bytes = 0;
      try {
        for (let index = 0; index < point.frames; index++) {
          setMessage('Checking and downloading part ' + (index + 1) + ' of ' + point.frames);
          const { line } = await step({ action: 'download', id: point.id, index });
          bytes += line.length + 1;
          if (stream) await stream.write(line + '\n');
          else chunks.push(new Blob([line + '\n']));
        }
        if (bytes !== point.bytes) throw new Error('The file is incomplete. Download again.');
        if (stream) {
          await stream.close();
          return 'Encrypted copy saved. Keep it outside this workspace.';
        }
      } catch (error) {
        if (stream) await stream.abort().catch(() => {});
        throw error;
      }
      const file = new Blob(chunks, { type: 'application/octet-stream' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      return 'Encrypted copy downloaded. Keep it outside this workspace.';
    });
  }

  function upload(selected: File) {
    void perform(async step => {
      const id = resume || crypto.randomUUID();
      let point: Point | undefined;
      let n = 0;
      for await (const line of frames(selected)) {
        if (point?.state === 'ready' && n >= point.frames) throw new Error('Unexpected data after the last part.');
        setMessage('Verifying part ' + (++n));
        point = await step({ action: 'import', id, line });
      }
      if (!point || point.state !== 'ready' || point.frames !== n) throw new Error('Incomplete file. Resume with the complete original file.');
      setResume('');
      return 'Encrypted file verified. Select Restore copy to create a separate workspace.';
    }, true);
  }

  function restore(point: Point) {
    void perform(async step => {
      const requestId = point.restoring?.id || crypto.randomUUID();
      let index = 0;
      while (true) {
        const result = await step({ action: 'restore', id: point.id, requestId, index });
        if (result.businessId) {
          window.location.assign('/dashboard');
          return 'Restored a separate owner-only workspace.';
        }
        index = result.next;
        setMessage('Restoring · ' + result.count.toLocaleString() + ' of ' + point.count.toLocaleString() + ' records');
      }
    }, true);
  }

  return <section aria-label="Recovery points" className="space-y-4 rounded-2xl border border-white/10 bg-[#101512] p-5 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-white"><ShieldCheck className="h-5 w-5 text-emerald-400" />Recovery points</h2>
      <button className={primary} disabled={busy || !list} onClick={() => save()}>Create recovery point</button>
    </div>
    <p className="text-zinc-400">Encrypted backups for all workspaces you own. Finish each backup within 55 minutes. Save a downloaded copy separately. Restore requires the original owner account and the service backup key.</p>
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/5 p-3">
      <div><p className="font-semibold text-white">Daily backups for this workspace · {list ? list.enabled ? 'On' : 'Off' : 'Loading'}</p>
        <p className="mt-1 text-xs text-zinc-400">Keeps three successful daily copies. Firestore reads, writes and storage apply.</p></div>
      {list && <button className={button} disabled={busy} onClick={() => perform(async step => {
        const result = await step({ action: 'schedule', businessId, enabled: !list.enabled });
        return result.enabled ? 'Daily backups enabled.' : 'Daily backups disabled. Existing points retained.';
      })}>{list.enabled ? 'Disable daily backups' : 'Enable daily backups'}</button>}
    </div>
    {list?.enabled && <p className="text-sm text-slate-300">{list.lastSuccess
      ? 'Last successful daily backup · ' + new Date(list.lastSuccess).toLocaleString()
      : 'No successful daily run recorded yet. Keep a manual copy until the first run completes.'}</p>}
    {list?.failure && <p className="text-amber-300">{list.failure}</p>}
    {error && <p role="alert" className="text-amber-300">{error}</p>}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p role="status" className="text-emerald-300">{message || (busy ? 'Working…' : '')}</p>
      {pausable && <button className={button} onClick={() => { pause.current = true; }}>Pause after this part</button>}
    </div>
    {confirm && <div className="space-y-3 rounded-xl border border-amber-300/30 p-4">
      <p>{confirm.restore ? 'Restore into a separate workspace and switch to it? Staff access and schedules will stay off.' :
        confirm.point.restoring ? 'Discard the unfinished copy? Your backup and original workspace will stay intact.' :
        'Permanently remove this point? Your actual workspace will remain unchanged.'}</p>
      <p className="font-semibold">{confirm.point.name} · {new Date(confirm.point.asOf).toLocaleString('en-IN')} · {confirm.point.count} records</p>
      <button className={button} onClick={() => confirm.restore ? restore(confirm.point) : perform(async step => {
        if (confirm.point.restoring) {
          await step({ action: 'discard', id: confirm.point.id, requestId: confirm.point.restoring.id });
          return 'Unfinished copy discarded. Recovery point retained.';
        }
        await step({ action: 'remove', id: confirm.point.id }); return 'Recovery point removed.';
      })}>{confirm.restore ? 'Confirm restore' : confirm.point.restoring ? 'Confirm discard' : 'Confirm removal'}</button>
      <button className="ml-4" onClick={() => setConfirm(undefined)}>Cancel</button>
    </div>}
    {list?.rows.length === 0 && <p className="text-zinc-400">No recovery points yet.</p>}
    <ul className="max-h-96 divide-y divide-white/10 overflow-auto">{list?.rows.map(point => <li key={point.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div className="min-w-0"><p className="break-words font-medium text-white">{point.name} · {point.automatic ? 'Daily' : 'Manual'} · {point.expired ? 'Expired' : point.state}</p>
        <p className="mt-1 text-xs text-zinc-400">{new Date(point.asOf).toLocaleString('en-IN')} · {point.count.toLocaleString()} records · {Math.ceil(point.bytes / 1024).toLocaleString()} KiB</p>
        {point.restored && <p className="mt-1 text-xs text-emerald-300">Previously restored as {point.restored}</p>}</div>
      <fieldset disabled={busy} className="flex flex-wrap gap-2">
        {point.state === 'saving' && !point.expired && <button className={button} onClick={() => save(point)}>Resume backup</button>}
        {point.state === 'ready' && <>
          <button className={button} onClick={() => download(point)}>Download encrypted copy</button>
          {!point.restoring?.cancelling && <button className={button} onClick={() => setConfirm({ point, restore: true })}>{point.restoring ? 'Resume restore' : 'Restore copy'}</button>}
        </>}
        <button className="px-2 text-zinc-400 hover:text-red-300" onClick={() => setConfirm({ point, restore: false })}>{point.restoring ? 'Discard unfinished copy' : 'Remove'}</button>
      </fieldset>
    </li>)}</ul>
    <div className="flex gap-3">
      <button disabled={busy} className={button} onClick={() => perform(async () => 'Recovery points refreshed.')}>Refresh points</button>
      {list?.next && <button className={button} disabled={busy} onClick={async () => {
        setBusy(true);
        try { setList(await send({ action: 'list', businessId, after: list.next })); }
        catch { setError('Could not retrieve older points.'); } finally { setBusy(false); }
      }}>Older points</button>}
    </div>
    <fieldset disabled={busy} className="space-y-3 border-t border-white/10 pt-4">
      <label className="grid gap-2"><span className="flex items-center gap-2 font-semibold"><Archive className="h-4 w-4" />Encrypted recovery file</span>
        <input type="file" accept=".umbackup" onChange={e => setFile(e.target.files?.[0])} /></label>
      <select aria-label="Import destination" className="max-w-full rounded bg-zinc-900 p-2" value={resume} onChange={e => setResume(e.target.value)}>
        <option value="">New import</option>
        {list?.rows.filter(p => p.state === 'importing').map(p => <option key={p.id} value={p.id}>Resume {new Date(p.asOf).toLocaleString('en-IN')} · {p.frames} parts</option>)}
      </select>
      <button disabled={!file} className={button + ' ml-2'} onClick={() => file && upload(file)}>Verify and import</button>
    </fieldset>
  </section>;
}
