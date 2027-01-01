'use client';

import Link from 'next/link';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { auth } from '@/lib/firebase/config';
import { accumulator, analyze, groups, merge, type Group, type PerformancePage as Page } from '@/lib/reports/performance';

type Report = ReturnType<typeof analyze> & { start: string; priorStart: string; end: string };
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const money = (n: number) => currency.format(n / 100);
const signed = (n: number) => (n > 0 ? '+' : '') + money(n);
const margin = (n: number | null) => n === null ? '—' : n.toFixed(1) + '%';
const card = 'rounded-2xl border border-white/10 bg-white/[.025] p-4 sm:p-5';
const button = 'min-h-11 rounded-xl border border-white/15 px-3 text-sm font-medium disabled:opacity-40 aria-pressed:bg-emerald-300 aria-pressed:text-black';
const labels = { products: 'Products & services', customers: 'Customers', expenses: 'Expenses' };

export default function PerformancePage() {
  const { isOwner, businessId } = useAuth();
  const [days, setDays] = useState(30);
  const [reload, setReload] = useState(0);
  if (!isOwner || !businessId) return <p>Only the business owner can view profitability.</p>;
  return <div className="mx-auto max-w-6xl space-y-5 pb-16 pt-4 text-sm text-zinc-300 [overflow-wrap:anywhere]">
    <Link className="text-emerald-300" href="/reports">← Reports</Link>
    <header className="flex flex-wrap items-center justify-between gap-4">
      <h1 className="font-heading text-3xl font-semibold text-white">Profitability</h1>
      <div className="flex flex-wrap gap-2">
        {[7, 30, 90].map(d => <button key={d} className={button} aria-pressed={days === d} onClick={() => setDays(d)}>{d} days</button>)}
        <button className={button} onClick={() => setReload(n => n + 1)}>Refresh</button>
      </div>
    </header>
    <Snapshot key={businessId + ':' + days + ':' + reload} businessId={businessId} days={days} />
  </div>;
}

function Snapshot({ businessId, days }: { businessId: string; days: number }) {
  const [report, setReport] = useState<Report>();
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function read() {
      const book = accumulator();
      let after: object | undefined;
      for (;;) {
        const token = await auth.currentUser?.getIdToken();
        if (!token) throw Error('Sign in again.');
        const response = await fetch('/api/reports/performance', {
          method: 'POST', signal, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ businessId, days, after }),
        });
        const page: Page & { error?: string } = await response.json();
        if (!response.ok) throw Error(page.error || 'Report unavailable.');
        if (signal.aborted) return;
        merge(book, page);
        if (!page.next) {
          setReport({ ...analyze(book), start: page.start, priorStart: page.priorStart, end: page.end });
          return;
        }
        setProgress(n => n + page.count);
        after = page.next;
      }
    }
    read().catch(err => { if (!signal.aborted) setError(err.message || 'Report unavailable.'); });
    return () => controller.abort();
  }, [businessId, days]);
  if (error) return <p role="alert">{error} Use Refresh to try again.</p>;
  if (!report) return <p role="status">Calculating profit… {progress.toLocaleString('en-IN')} records processed</p>;
  const { current: c, prior: p, loss, rise, best } = report;
  const uncertain = !!(c.review || p.review);
  const drivers = [
    ['Net sales', report.salesChange], ['Cost of sales', -report.costChange], ['Expenses and losses', -report.spendChange],
  ] as const;
  const scale = Math.max(1, ...drivers.map(([, n]) => Math.abs(n)));
  return <>
    <p>{report.start} to {report.end} IST · Compared with the preceding {days} days starting {report.priorStart}.</p>
    {uncertain && <p className="rounded-xl bg-amber-300/10 p-4 text-amber-200" role="status">
      Provisional profit · {c.review} entries this period and {p.review} previously need review. Missing or zero costs count as zero and can overstate profit. Unreconciled invoices use their recorded subtotal after discounts. Check the flagged entries before acting.
    </p>}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {([['Net sales', money(c.revenue), money(p.revenue)], ['Gross profit', money(c.gross), money(p.gross)],
        ['Net profit', money(c.net), money(p.net)], ['Net margin', margin(c.margin), margin(p.margin)]] as const)
        .map(([title, value, prior]) => <div key={title} className={card}>{title}
          <strong className="my-1 block text-xl text-white">{value}</strong>Prior {prior}</div>)}
    </div>
    <div className="grid gap-4 lg:grid-cols-2">
      <section className={card}>
        <h2 className="text-lg font-semibold text-white">Profit change · {signed(report.change)}</h2>
        <p className="mb-4 text-xs">Each bar shows the effect on profit versus the prior period.</p>
        {drivers.map(([label, n]) => <div className="mt-3" key={label}>
          <div className="flex flex-wrap justify-between gap-1"><span>{label}</span><span>{signed(n)}</span></div>
          <div className="relative mt-1 h-2 rounded bg-white/5"><div className={'absolute h-2 rounded ' + (n < 0 ? 'right-1/2 bg-amber-300' : 'left-1/2 bg-emerald-300')}
            style={{ width: 50 * Math.abs(n) / scale + '%' }} /></div>
        </div>)}
        <p className="mt-4 text-xs leading-5">{c.invoices} invoices · Sales credits {money(c.credits)} · Cost of sales {money(c.cost)} · Operating expenses {money(c.operating)} · Inventory losses {money(c.loss)}</p>
      </section>
      <section className={card + ' space-y-3'}>
        <h2 className="text-lg font-semibold text-white">Priorities for next month</h2>
        {c.review > 0 && <p>Verify missing costs and unallocated amounts before revising prices.</p>}
        {loss && <p>Review {loss.name}. Its contribution was {money(loss.value)}. Check returns, stock losses and discounts before changing the price.</p>}
        {rise && <p>Largest spending increase · {rise.name} rose by {money(rise.delta)} from {money(rise.previous)}. Check whether it will recur.</p>}
        {best && <p>Highest recorded customer contribution · {best.name} generated {money(best.value)} before overhead. Check upcoming orders.</p>}
        {!c.review && !loss && !rise && !best && <p>No specific action identified from the recorded activity.</p>}
        <div className="flex flex-wrap gap-4 text-emerald-300">
          <Link href="/sales">Sales</Link><Link href="/expenses">Expenses</Link><Link href="/inventory">Inventory</Link>
        </div>
      </section>
    </div>
    <Breakdown report={report} />
    <details className={card}>
      <summary className="cursor-pointer text-white">How profit is calculated</summary>
      <p className="mt-3">Net sales exclude GST and deduct discounts and posted sales credits. We use costs saved on invoice lines and allocated costs on returns. Payments and stock purchases do not directly affect profit. Net profit deducts recorded operating expenses and inventory losses from gross profit.</p>
      <p className="mt-2">Customers are grouped by ID, with walk-ins combined. Their contribution is gross profit before shared costs. Product contribution also deducts linked inventory losses. Rankings place flagged entries last. A dash means there were no positive net sales to calculate a margin. Changes compare equal calendar periods, including today’s activity.</p>
    </details>
  </>;
}

function Breakdown({ report }: { report: Report }) {
  const [group, setGroup] = useState<Group>('products');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState('all');
  const term = useDeferredValue(search);
  const expenses = group === 'expenses';
  const rows = useMemo(() => {
    const q = term.normalize().trim().toLowerCase();
    return report[group].filter(row => (!q || row.name.normalize().toLowerCase().includes(q)) &&
      (filter === 'all' || (filter === 'review' ? row.review || row.priorReview : expenses ? row.delta > 0 : row.value < 0)));
  }, [report, group, term, filter, expenses]);
  return <section className={card + ' space-y-4'}>
    <div className="flex flex-wrap gap-2">
      {groups.map(key => <button key={key} className={button} aria-pressed={group === key}
        onClick={() => { setGroup(key); setFilter('all'); setPage(0); setSearch(''); }}>{labels[key]}</button>)}
    </div>
    <div className="flex flex-wrap items-center gap-3">
      <input type="search" aria-label="Search performance" value={search} placeholder="Search names"
        onChange={e => { setSearch(e.target.value); setPage(0); }} className="min-h-11 w-full min-w-0 rounded-xl border border-white/15 bg-black/30 px-3 text-base sm:w-64" />
      <select aria-label="Filter performance" className={button + ' max-w-full bg-zinc-950'} value={filter}
        onChange={e => { setFilter(e.target.value); setPage(0); }}>
        <option value="all">All entries</option><option value="focus">{expenses ? 'Spending increased' : 'Negative contribution'}</option>
        {!expenses && <option value="review">Needs review</option>}
      </select>
      <span role="status">{rows.length} {rows.length === 1 ? 'result' : 'results'}</span>
    </div>
    <ul className="divide-y divide-white/10">{rows.slice(page * 20, page * 20 + 20).map(row =>
      <li key={row.id} className="grid gap-2 py-3 sm:grid-cols-3">
        <div className="font-semibold text-white">{row.name}
          {!!(row.review || row.priorReview) && <span className="block text-amber-300">Needs review</span>}</div>
        <div>{expenses ? 'Spending' : 'Contribution'} <strong className={row.value < 0 ? 'text-amber-300' : 'text-white'}>{money(row.value)}</strong>
          {!expenses && <p>Net sales {money(row.revenue)} · {margin(row.margin)}</p>}</div>
        <div>Prior {money(row.previous)}<p>Change {signed(row.delta)}</p></div>
      </li>)}</ul>
    {rows.length > 20 && <div className="flex items-center justify-end gap-3">
      <button className={button} disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
      {page + 1} / {Math.ceil(rows.length / 20)}
      <button className={button} disabled={(page + 1) * 20 >= rows.length} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
  </section>;
}
