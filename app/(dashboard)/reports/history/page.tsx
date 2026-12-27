'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { financialRequest } from '@/lib/finance/client';
import type { Entry } from '@/lib/finance/history';
import { useTransactionStore } from '@/store/useTransactionStore';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useExpenseStore } from '@/store/useExpenseStore';

type Row = Pick<Entry, 'actor' | 'label' | 'action' | 'reference' | 'reason'> & { at: string; id: string };
type Page = { rows: Row[]; through: string | null; revision: number; next: string | null };
type Detail = Entry & Row & { corrected: boolean };
const card = 'rounded-2xl border border-white/10 bg-[#101312] p-5';
const button = 'rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-40';
const input = 'rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-white [color-scheme:dark]';
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

function Snapshot({ title, values }: { title: string; values: object | null }) {
  return <section className="min-w-0 rounded-xl bg-white/5 p-4">
    <h3 className="mb-3 font-semibold text-white">{title}</h3>
    {!values ? <p>No record</p> : <dl className="space-y-2 text-sm">
      {Object.entries(values).filter(([, v]) => v !== '').map(([key, v]) =>
        <div key={key} className="flex flex-wrap justify-between gap-x-3 border-b border-white/5 pb-2">
          <dt className="capitalize text-zinc-400">{key.replace(/[A-Z]/g, c => ' ' + c.toLowerCase())}</dt>
          <dd className="min-w-0 break-words text-white">{v == null ? '—' : typeof v === 'object'
            ? <pre className="whitespace-pre-wrap break-all text-xs">{JSON.stringify(v, null, 2)}</pre>
            : typeof v === 'number' && ['amount', 'grandTotal', 'amountPaid', 'returnedTotal', 'taxAmountTotal', 'discountTotal', 'subTotal'].includes(key)
              ? money.format(v) : String(v)}</dd>
        </div>)}
    </dl>}
  </section>;
}

export default function HistoryPage() {
  const { businessId, isOwner } = useAuth();
  return isOwner && businessId ? <History key={businessId} businessId={businessId} /> : <p>Only the workspace owner can access financial history.</p>;
}

function History({ businessId }: { businessId: string }) {
  const [page, setPage] = useState<Page>();
  const [detail, setDetail] = useState<Detail>();
  const [day, setDay] = useState('');
  const [reason, setReason] = useState('');
  const [lockReason, setLockReason] = useState('');
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    financialRequest(businessId, { action: 'list' }).then(data => {
      if (active) { setPage(data); setDay(data.through ?? ''); }
    }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [businessId]);

  async function perform(fields: Record<string, unknown>) {
    setBusy(true); setError(''); setMessage('');
    try {
      if (fields.action === 'detail') {
        setDetail(await financialRequest(businessId, fields));
        setReason('');
        return;
      }
      if (fields.action !== 'list') {
        await financialRequest(businessId, { ...fields, requestId: crypto.randomUUID() });
        if (fields.action === 'correct' && useTransactionStore.getState().access?.businessId === businessId) {
          // A prior request must not repopulate the store with pre-correction amounts.
          useTransactionStore.setState({ transactions: [], transactionsReady: false, request: null, isLoading: false });
          const inventory = useMasterDataStore.getState();
          const expenses = useExpenseStore.getState();
          if (detail?.recovery === 'restore edit' && inventory.businessId === businessId) void inventory.fetchData();
          if (detail?.recovery === 'recover expense' && expenses.businessId === businessId) void expenses.fetchData();
        }
        setMessage('Recorded in financial history. Rerun Financial health to verify the latest balances.');
        setLockReason(''); setReason('');
      }
      const next = await financialRequest(businessId, { action: 'list', after: fields.after });
      setPage(next); setDay(next.through ?? ''); setDetail(undefined);
    } catch (e) { setError(e instanceof Error ? e.message : 'Refresh and verify the latest history.'); }
    finally { setBusy(false); }
  }

  return <div className="mx-auto max-w-6xl space-y-5 pb-12 text-zinc-300">
    <Link className="text-sm text-emerald-400" href="/reports">← Reports</Link>
    <h1 className="text-3xl font-semibold text-white">Financial history</h1>
    <p className="text-sm">Owner controls for sales, purchase bills, payments, returns and expenses. Earlier activity without saved versions is available in the existing audit log.</p>
    {page && <details className={card}>
      <summary className="cursor-pointer font-semibold text-white">Period lock · {page.through ? 'Closed through ' + page.through : 'All dates open'}</summary>
      <p className="my-3 text-sm">The closing date is inclusive. Both dates on edited documents must be open. New collections and returns use their posting day. Direct standalone payments are disabled while a lock is active. This lock covers the trading ledger and expenses.</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">Close through<input type="date" className={input} value={day} onChange={e => setDay(e.target.value)} /></label>
        <label className="grid grow gap-1 text-sm">Period change reason<input className={input} maxLength={500} value={lockReason} onChange={e => setLockReason(e.target.value)} /></label>
        <button className={button} disabled={busy || !day || day === page.through || lockReason.trim().length < 4}
          onClick={() => perform({ action: 'period', through: day, revision: page.revision, reason: lockReason })}>Approve closing date</button>
        {page.through && <button className={button} disabled={busy || lockReason.trim().length < 4}
          onClick={() => perform({ action: 'period', through: null, revision: page.revision, reason: lockReason })}>Reopen all dates</button>}
      </div>
    </details>}
    {message && <p role="status" className="text-emerald-400">{message}</p>}
    {error && <p role="alert" className="text-rose-300">{error}</p>}
    {detail ? <section className={card + ' space-y-4'}>
      <button className="text-sm text-emerald-400" disabled={busy} onClick={() => { setDetail(undefined); setError(''); }}>← Back to history</button>
      <h2 className="break-words text-xl font-semibold text-white">{detail.action} · {detail.label}</h2>
      <p className="break-all text-sm">{new Date(detail.at).toLocaleString('en-IN')} · {detail.actor} · {detail.reference} {detail.related}</p>
      {detail.reason && <p className="break-words">{detail.reason}</p>}
      {detail.source && <button className={button} disabled={busy} onClick={() => perform({ action: 'detail', eventId: detail.source })}>View original change</button>}
      <div className="grid gap-3 md:grid-cols-2"><Snapshot title="Before" values={detail.before} /><Snapshot title="After" values={detail.after} /></div>
      {detail.corrected ? <p>Correction already recorded.</p> : detail.recovery && <div className="space-y-3">
        <p className="text-sm">{detail.recovery === 'recover expense' ? 'Recovery creates a new expense with the original date and amount.' :
          'Approval restores the previous financial values using a new revision. Only the latest eligible version can be corrected.'}</p>
        <label className="grid gap-1">Correction reason<input maxLength={500} className={input} placeholder="At least four characters" value={reason} onChange={e => setReason(e.target.value)} /></label>
        <button className={button} disabled={busy || reason.trim().length < 4} onClick={() => perform({ action: 'correct', eventId: detail.id, reason })}>Approve and {detail.recovery}</button>
      </div>}
    </section> : <section className={card}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold text-white">Recorded changes</h2>
        <button className={button} disabled={busy} onClick={() => perform({ action: 'list' })}>Latest changes</button></div>
      {busy && <p>Loading history…</p>}
      {!page?.rows.length && !busy && <p>No saved versions yet.</p>}
      {page?.rows.map(row => <button key={row.id} disabled={busy} onClick={() => perform({ action: 'detail', eventId: row.id })}
        className="flex w-full flex-wrap items-center justify-between gap-2 border-t border-white/10 py-4 text-left text-sm hover:bg-white/5">
        <span className="min-w-0 break-words"><strong className="text-white">{row.action} · {row.label}</strong>
          <span className="mt-1 block break-all text-xs text-zinc-400">{new Date(row.at).toLocaleString('en-IN')} · {row.actor}</span>{row.reason}</span>
        <span className="text-emerald-400">Compare →</span></button>)}
      {page?.next && <button className={button} disabled={busy} onClick={() => perform({ action: 'list', after: page.next })}>Older changes</button>}
    </section>}
  </div>;
}
