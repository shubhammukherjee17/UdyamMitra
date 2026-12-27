'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Activity, ChevronDown } from 'lucide-react';
import { auth } from '@/lib/firebase/config';
import { financialRequest } from '@/lib/finance/client';
import type { HealthReport } from '@/lib/health/reconcile';
import type { HealthAction } from '@/lib/health/monitor';

type Status = { enabled: boolean; running: boolean; failed: boolean; reviews?: Record<number, { id: string; resolved: boolean; reason: string }>; report: (HealthReport & { asOf: string }) | null };
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const button = 'rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-50';

export function FinancialHealth({ businessId }: { businessId: string }) {
  const [status, setStatus] = useState<Status>();
  const [busy, setBusy] = useState<HealthAction>();
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState<number>();
  const [note, setNote] = useState('');
  const request = useCallback(async (action: HealthAction, signal?: AbortSignal) => {
    setBusy(action);
    setReview(undefined);
    setError('');
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Sign in to check your records.');
      const response = await fetch('/api/health', {
        method: 'POST', signal, body: JSON.stringify({ businessId, action }),
        headers: { Authorization: 'Bearer ' + await user.getIdToken(), 'Content-Type': 'application/json' },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Check failed. Try again.');
      if (!signal?.aborted) setStatus(data);
    } catch (e) {
      if (!signal?.aborted) setError(e instanceof Error ? e.message : 'Unable to load results.');
    } finally {
      if (!signal?.aborted) setBusy(undefined);
    }
  }, [businessId]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => void request('status', controller.signal), 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [request]);

  const report = status?.report;
  async function resolve(index: number) {
    setBusy('status');
    const prior = status?.reviews?.[index];
    try {
      await financialRequest(businessId, { action: 'review', asOf: report?.asOf, index, reason: note,
        requestId: crypto.randomUUID(), previous: prior?.id ?? null, resolved: !prior?.resolved });
      setReview(undefined);
      await request('status');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Refresh the latest report.');
      setBusy(undefined);
    }
  }
  const partial = report && (!report.salesReady || !report.purchasesReady || report.unverified > 0);
  const stale = report && status?.enabled && Date.now() - Date.parse(report.asOf) > 48 * 3600000;
  const state = busy === 'run' || status?.running ? 'Checking records…' : status?.failed ? 'Last check failed'
    : !report ? 'No check yet' : report.total ? report.total + ' to review' : partial ? 'Partial coverage' : 'No discrepancies found';

  return <section aria-label="Financial health" className="rounded-2xl border border-white/10 bg-[#101312] p-4 print:hidden sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex flex-wrap items-center gap-3 text-left">
        <Activity className="h-5 w-5 text-emerald-400" />
        <span className="font-semibold text-white">Financial health</span>
        <span aria-live="polite" className={status?.failed || report?.total || partial || stale ? 'text-sm text-amber-300' : 'text-sm text-zinc-300'}>{state}</span>
        <ChevronDown className={'h-4 w-4 text-zinc-400 ' + (open ? 'rotate-180' : '')} />
      </button>
      <div className="flex flex-wrap items-center gap-3">
        {status && <span className="text-xs text-zinc-400">Daily checks {status.enabled ? 'on' : 'off'}</span>}
        {status?.running || error ? <button disabled={!!busy} className={button} onClick={() => request('status')}>Refresh status</button> : null}
        <button disabled={!!busy || status?.running} className={button} onClick={() => { setOpen(true); void request('run'); }}>Run check</button>
      </div>
    </div>
    {report && <p className="mt-2 text-xs text-zinc-400">Last completed snapshot · {new Date(report.asOf).toLocaleString('en-IN')}</p>}
    {stale && <p className="mt-2 text-sm text-amber-300">Daily check overdue. Run a fresh check.</p>}
    {error && <p role="alert" className="mt-2 text-sm text-rose-300">{error}</p>}
    {open && <div className="mt-4 space-y-4 border-t border-white/10 pt-4 text-sm text-zinc-300">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl">Check all recorded periods without changing your books. Daily checks read the ledger and stock history and can increase Firestore usage. Results appear here.</p>
        {status && <button className={button} disabled={!!busy} onClick={() => request(status.enabled ? 'disable' : 'enable')}>
          {status.enabled ? 'Disable daily checks' : 'Enable daily checks'}
        </button>}
      </div>
      {report && <>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {([['Net sales', report.sales], ['Net purchases', report.purchases], ['Party receivables', report.receivable], ['Party payables', report.payable]] as const).map(([label, amount]) =>
            <div key={label} className="rounded-xl bg-white/5 p-3"><dt className="text-xs text-zinc-400">{label}</dt><dd className="mt-1 break-words text-lg font-semibold text-white">{rupees.format(amount / 100)}</dd></div>)}
        </dl>
        <p>{report.transactions} transactions · {report.products} products · {report.parties} parties. Party balances include opening amounts and exclude walk-ins.</p>
        {(!report.salesReady || !report.purchasesReady) && <p className="text-amber-300">Summary checks pending. Open {!report.salesReady && <Link className="underline" href="/sales">Sales</Link>}{!report.salesReady && !report.purchasesReady && ' and '}{!report.purchasesReady && <Link className="underline" href="/purchases">Purchases</Link>} to finish indexing, then rerun.</p>}
        {report.unverified > 0 && <p className="text-amber-300">{report.unverified} checks lacked supporting lines, linked receipts or opening quantities. Verify older records manually.</p>}
        {report.total > 0 && <>
          <p className="text-amber-300">{Object.entries(report.counts).map(([name, n]) => name + ' (' + n + ')').join(' · ')}</p>
          <p>Showing {report.issues.length} of {report.total} findings. Review the source records, then rerun the check.</p>
          <ul className="max-h-96 divide-y divide-white/10 overflow-auto">{report.issues.map((issue, index) =>
            <li className="flex flex-wrap items-baseline justify-between gap-2 py-3" key={index}>
              <span className="min-w-0 break-words"><b className="text-white">{issue.area} · {issue.reference}</b> — {issue.detail}</span>
              <Link className="text-emerald-400 underline" href={issue.href}>Review</Link>
              {status?.reviews?.[index] && <p className="w-full break-words text-xs">{status.reviews[index].resolved ? 'Resolved' : 'Reopened'} · {status.reviews[index].reason}</p>}
              <button className={button} disabled={!!busy} onClick={() => { setReview(review === index ? undefined : index); setNote(''); }}>
                {status?.reviews?.[index]?.resolved ? 'Reopen finding' : 'Mark resolved'}
              </button>
              {review === index && <div className="w-full space-y-2">
                <p>Notes stay in Financial history. A new check verifies the records again.</p>
                <input aria-label="Review note" className="w-full rounded border border-white/15 bg-black/30 p-2" value={note} maxLength={500} onChange={e => setNote(e.target.value)} />
                <button className={button} disabled={!!busy || note.trim().length < 4} onClick={() => resolve(index)}>Save review</button>
              </div>}
            </li>)}</ul>
        </>}
      </>}
    </div>}
  </section>;
}
