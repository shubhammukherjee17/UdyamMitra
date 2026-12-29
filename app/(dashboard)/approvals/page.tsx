'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth, usePermission } from '@/hooks/useAuth';
import { approvalsFetch, type ApprovalPage } from '@/lib/approvals/client';
import type { ApprovalRequest, ApprovalRow } from '@/lib/approvals/request';
import { workspaceRevision } from '@/lib/workspace/revision';

const button = 'rounded-lg border border-zinc-700 px-3 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50';
const card = 'space-y-3 rounded-xl border border-white/10 bg-[#141414] p-4';
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

function DateTime({ value }: { value: string }) {
  return <time dateTime={value}>{new Date(value).toLocaleString()}</time>;
}

export default function ApprovalsPage() {
  const { businessId, isOwner } = useAuth();
  const purchaseAccess = usePermission('purchases');
  const expenseAccess = usePermission('expenses');
  const canView = isOwner || purchaseAccess || expenseAccess;
  const params = useSearchParams();
  const [tab, setTab] = useState<'requests' | 'pending' | 'audit'>(isOwner && params.get('tab') === 'pending' ? 'pending' : 'requests');
  const [page, setPage] = useState<ApprovalPage>();
  const [history, setHistory] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const pending = useRef(false);
  const after = history.at(-1);

  useEffect(() => {
    if (!businessId || !canView) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ businessId, tab });
    if (after) params.set('after', after);
    void approvalsFetch<ApprovalPage>(params, controller.signal).then(result => {
      if (!controller.signal.aborted) setPage(result);
    }).catch(error => {
      if (!controller.signal.aborted) setLoadError(error.message);
    });
    return () => controller.abort();
  }, [businessId, canView, tab, revision, after]);

  function refresh() {
    setLoadError('');
    setRevision(value => value + 1);
  }

  async function change(request: ApprovalRequest, success: string) {
    if (pending.current) return;
    pending.current = true;
    const isCurrent = workspaceRevision.capture();
    setBusy(true);
    setActionError('');
    setNotice('');
    try {
      await approvalsFetch(request);
      if (!isCurrent()) return;
      setNotice(success);
      if (tab === 'pending') setHistory([]);
      refresh();
    } catch (error) {
      if (isCurrent()) setActionError(error instanceof Error ? error.message : 'Could not update approval.');
    } finally {
      pending.current = false;
      if (isCurrent()) setBusy(false);
    }
  }

  function decide(event: FormEvent<HTMLFormElement>, row: ApprovalRow) {
    event.preventDefault();
    if (!businessId) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const action = submitter?.getAttribute('value');
    if (action !== 'approve' && action !== 'reject') return;
    const note = String(new FormData(event.currentTarget).get('note') ?? '').trim();
    if (action === 'reject' && !note) {
      setActionError('Enter a reason for rejecting this request.');
      return;
    }
    void change({ action, businessId, approvalId: row.id, note },
      action === 'approve' ? 'Request approved and posted.' : 'Request rejected.');
  }

  function navigate(nextTab: typeof tab, cursors: string[]) {
    setPage(undefined);
    setLoadError('');
    setActionError('');
    setNotice('');
    setTab(nextTab);
    setHistory(cursors);
  }

  if (!canView || !businessId) return <p className="p-6 text-zinc-400">You do not have access to approvals.</p>;

  return (
    <main className="mx-auto max-w-5xl space-y-5 pb-12 pt-4 text-zinc-200">
      <h1 className="text-3xl font-semibold text-white">Approvals</h1>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={busy || tab === 'requests'}
          onClick={() => navigate('requests', [])}>Requests</button>
        {isOwner && <button type="button" className={button} disabled={busy || tab === 'pending'}
          onClick={() => navigate('pending', [])}>Pending decisions</button>}
        {isOwner && <button type="button" className={button} disabled={busy || tab === 'audit'}
          onClick={() => navigate('audit', [])}>Business audit history</button>}
        <button type="button" className={button} disabled={busy} onClick={refresh}>Refresh</button>
      </div>
      {tab === 'requests' && page?.owner && <section className={card}>
        <h2 className="font-semibold text-white">Posting policy</h2>
        <p className="text-sm text-zinc-400">{page.required
          ? 'Staff must request owner approval to post or update a purchase bill or record an expense.'
          : 'Staff with edit access can post directly or request approval.'}</p>
        <button type="button" className={button} disabled={busy} onClick={() => void change(
          { action: 'policy', businessId, required: !page.required }, 'Posting policy saved.',
        )}>{page.required ? 'Allow staff to post directly' : 'Require owner approval'}</button>
      </section>}
      {(loadError || actionError) && <p role="alert" className="text-sm text-red-300">{loadError || actionError}</p>}
      {notice && <p role="status" className="text-sm text-emerald-400">{notice}</p>}
      {!page && !loadError && <p role="status" className="text-zinc-400">Loading {tab === 'audit' ? 'audit history' : 'requests'}…</p>}
      {tab === 'pending' && page?.requests?.length === 0 && <p>No pending decisions.</p>}
      {tab === 'requests' && page?.requests?.length === 0 && <p className="text-zinc-400">No requests on this page.</p>}
      {page?.requests?.map(row => <article key={row.id} className={card} aria-label={row.title}>
        <div className="flex flex-wrap items-baseline justify-between gap-1">
          <h2 className="font-semibold text-white">{row.title} · {currency.format(row.amount)}</h2>
          <span className="capitalize">{row.status}</span>
        </div>
        <p className="break-all text-xs text-zinc-400">Requested by {row.requestedBy} on <DateTime value={row.createdAt} /> · Record date {row.date}</p>
        <ul className="space-y-1 break-words text-sm text-zinc-300">{row.details.map((detail, index) => <li key={index}>{detail}</li>)}</ul>
        {row.decidedAt && <p className="break-all text-xs text-zinc-400">Reviewed by {row.decidedBy} on <DateTime value={row.decidedAt} /></p>}
        {row.decisionNote && <p className="break-words text-sm">{row.decisionNote}</p>}
        {row.recordId && <Link className="text-sm text-emerald-400 underline"
          href={row.kind === 'purchases' ? `/purchases/${encodeURIComponent(row.recordId)}` : '/expenses'}>
          {row.kind === 'purchases' ? 'View posted bill' : 'View expenses'}
        </Link>}
        {page.owner && row.status === 'pending' && <form className="flex flex-wrap items-end gap-2" onSubmit={event => decide(event, row)}>
          <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs text-zinc-300">
            Decision note (required to reject)
            <input name="note" maxLength={500} disabled={busy} className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white" />
          </label>
          <button type="submit" value="approve" className={button} disabled={busy}>Approve and post</button>
          <button type="submit" value="reject" className={button} disabled={busy}>Reject</button>
        </form>}
      </article>)}
      {tab === 'audit' && page?.events?.length === 0 && <p className="text-zinc-400">No audit events yet.</p>}
      {page?.events?.map(event => <article key={event.id} className={card}>
        <div className="flex flex-wrap justify-between gap-2">
          <h2 className="font-semibold text-white">{event.action}</h2>
          <span className="capitalize">{event.outcome}</span>
        </div>
        <p className="break-all text-xs text-zinc-400">{event.actor} · <DateTime value={event.at} /></p>
        <p className="break-words text-sm">{event.detail}</p>
        {event.reference && <p className="break-all text-xs text-zinc-400">Reference {event.reference}</p>}
      </article>)}
      <div className="flex gap-2">
        {history.length > 0 && <button type="button" className={button} disabled={busy}
          onClick={() => navigate(tab, history.slice(0, -1))}>Previous page</button>}
        {page?.next && <button type="button" className={button} disabled={busy}
          onClick={() => navigate(tab, [...history, page.next!])}>Next page</button>}
      </div>
    </main>
  );
}
