'use client';

import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { usePermission } from '@/hooks/useAuth';
import Link from 'next/link';
import { auth } from '@/lib/firebase/config';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { accumulate, filters, matches, stockReport, type MovementPage, type Movement, type Insight } from '@/lib/inventory/monitor';
import { addCalendarDays } from '@/lib/recurring/schedule';
import { itemDisplayName } from '@/lib/inventory/catalog';
import { catalogSearch } from '@/lib/inventory/search';
import { pageWindow } from '@/lib/workspace/pagination';
import { TablePagination } from '@/components/ui/TablePagination';

const DemandForecast = dynamic(() => import('@/components/inventory/DemandForecast'), {
  loading: () => <p role="status">Preparing demand forecast…</p>,
});

const PurchasePlanner = dynamic(() => import('@/components/inventory/PurchasePlanner'), {
  loading: () => <p role="status">Loading purchase planner…</p>,
});

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
type Group = keyof typeof filters;
type Activity = { today: string; movements: Map<string, Movement> };

async function loadActivity(businessId: string, signal: AbortSignal, progress: (n: number) => void) {
  const movements = new Map<string, Movement>();
  let after: MovementPage['next'], today = '', count = 0;
  do {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error();
    const response = await fetch('/api/inventory/monitor', {
      method: 'POST', signal, body: JSON.stringify({ businessId, after }),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    });
    if (!response.ok) throw new Error();
    const page: MovementPage = await response.json();
    signal.throwIfAborted();
    if (today && today !== page.today) throw new Error();
    today = page.today;
    for (const [id, delta] of page.entries) accumulate(movements, id, delta);
    count += page.count;
    progress(count);
    after = page.next;
  } while (after);
  return { today, movements };
}

function Product({ row, today }: { row: Insight; today: string }) {
  const { item, issue, onHand, last, days, sold, credits, cost } = row;
  const cover = days === null ? 'No net demand to forecast' : days === 0 ? 'Out of stock'
    : days > 365 ? 'Over a year left' : days + (days === 1 ? ' day left' : ' days left');
  return <li className="grid gap-3 border-t border-white/10 p-4 sm:grid-cols-2 lg:grid-cols-3 [overflow-wrap:anywhere]">
    <div>
      <Link className="font-semibold text-white hover:underline" href={'/inventory?record=' + encodeURIComponent(item.id)} prefetch={false}>{itemDisplayName(item)}</Link>
      <p className="text-zinc-400">{issue || onHand + ' ' + item.unit + ' on hand'}</p>
    </div>
    <div>
      <p>{filters[row.group]}{last && ' · Last sale ' + last}</p>
      <p className="text-zinc-400">{sold} sold · {credits} returned in 30 days</p>
    </div>
    {!issue && <div>
      <p className={days !== null && days <= 7 ? 'text-amber-300' : 'text-white'}>
        {cover}{days !== null && days > 0 && days <= 365 && ' · Est. stockout ' + addCalendarDays(today, days)}
      </p>
      <p className="text-zinc-400">{days !== null && days > 90 ? 'Overstock · ' : ''}
        {cost === null ? 'Cost unavailable' : currency.format(cost / 100) + ' at cost'}</p>
    </div>}
  </li>;
}

export default function StockMonitor({ businessId, godowns }: { businessId: string; godowns: Map<string, string> }) {
  const canPlan = usePermission('purchases');
  const [view, setView] = useState<'outlook' | 'plan' | 'forecast'>('outlook');
  const planning = view === 'plan';
  const { items, isLoading, dataReady, fetchData } = useMasterDataStore();
  const [activity, setActivity] = useState<Activity>();
  const [revision, setRevision] = useState(0);
  const [failed, setFailed] = useState(false);
  const [count, setCount] = useState(0);
  const [filter, setFilter] = useState<Group>('all');
  const [term, setTerm] = useState('');
  const query = useDeferredValue(term);
  const [page, setPage] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    loadActivity(businessId, controller.signal, setCount).then(data => {
      if (!controller.signal.aborted) setActivity(data);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [businessId, revision]);

  const report = useMemo(() => {
    if (!activity || !dataReady) return;
    try { return stockReport(items, godowns, activity.movements, activity.today); }
    catch { return null; }
  }, [items, activity, dataReady, godowns]);
  const searching = !!query.trim();
  const search = useMemo(() => searching ? catalogSearch(items) : null, [items, searching]);
  const rows = useMemo(() => {
    const selected = search && new Set(search(query));
    return report?.rows.filter(row => matches(row, filter) && (!selected || selected.has(row.item))) ?? [];
  }, [query, report, filter, search]);
  const range = pageWindow(rows.length, page);
  const error = failed || (!dataReady && !isLoading) || report === null;
  const choose = (group: Group) => { setPage(0); setFilter(group); };
  const cards = report && [
    ['urgent', report.urgent], ['excess', report.excess], ['dormant', report.dormant], ['check', report.invalid],
  ] as const;
  return <section className="space-y-4 text-sm text-zinc-200">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold text-white">Stock outlook</h2>
      {view !== 'plan' && <button type="button" aria-pressed={view === 'forecast'}
        onClick={() => setView(view === 'forecast' ? 'outlook' : 'forecast')}
        className="min-h-11 rounded-xl border border-emerald-400/40 px-4 font-semibold text-emerald-300">
        {view === 'forecast' ? 'Back to outlook' : 'Demand forecast'}
      </button>}
      {canPlan && view !== 'forecast' && <button type="button" aria-pressed={planning} onClick={() => setView(planning ? 'outlook' : 'plan')}
        className="min-h-11 rounded-xl bg-brand-primary px-4 font-semibold text-black">
        {planning ? 'Back to outlook' : 'Plan purchases'}
      </button>}
      <button type="button" disabled={isLoading || (!activity && !failed)} className="min-h-11 rounded-xl border border-white/15 px-4 disabled:opacity-50"
        onClick={() => { setCount(0); setFailed(false); setActivity(undefined); setRevision(n => n + 1); void fetchData(); }}>Refresh outlook</button>
    </div>
    {error ? <p role="alert">Stock outlook unavailable. Refresh to retry.</p>
      : !report || !activity || isLoading ? <p role="status">Checking sales and returns… {count} records read</p>
      : !report.rows.length ? <p>Add products to monitor stock. Services are excluded.</p>
      : view === 'forecast' ? <DemandForecast rows={report.rows} movements={activity.movements} today={activity.today}
          businessId={businessId} canPlan={canPlan} />
      : planning && canPlan ? <PurchasePlanner rows={report.rows} businessId={businessId} today={activity.today} />
      : <>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {cards?.map(([key, value]) => <button type="button" key={key} aria-pressed={filter === key}
            onClick={() => { choose(key === filter ? 'all' : key); setTerm(''); }}
            className="rounded-xl border border-white/10 bg-white/[.03] p-3 text-left aria-pressed:border-brand-primary">
            <span className="block text-xl font-semibold text-white">{value}</span>{filters[key]}
          </button>)}
        </div>
        <p>Estimated capital tied up in dead stock candidates <strong className="text-white">{currency.format(report.blocked / 100)}</strong>
          {report.missing > 0 && ' · Excludes ' + report.missing + ' without usable costs'}</p>
        <details className="text-zinc-400">
          <summary className="cursor-pointer text-zinc-200">How estimates work · Through {activity.today} IST</summary>
          <p className="mt-2">Across all locations, we divide on-hand stock by average daily sales after returns over 30 calendar days, rounding up. Estimates assume steady demand and no replenishment. Review orders and supplier lead times before buying.</p>
          <p>Fast products sold on 10+ days, regular on 3–9 and slow on 1–2. Over 90 days of cover suggests overstock. Products with no positive net sales have no forecast.</p>
          <p>Dead stock candidates have stock left and last sold 90–179 days ago. No recorded sale in 180 days can also mean a new product. Values use current purchase prices. Products with count issues are excluded from estimates.</p>
        </details>
        <div className="grid gap-2 sm:grid-cols-2">
          <input type="search" aria-label="Search monitored products" placeholder="Search products or barcodes" value={term}
            onChange={e => { setTerm(e.target.value); setPage(0); }} className="min-w-0 rounded-xl border border-white/15 bg-transparent p-3 text-base" />
          <select aria-label="Stock outlook filter" className="min-w-0 rounded-xl border border-white/15 bg-zinc-950 p-3 text-base"
            value={filter} onChange={e => choose(e.target.value as Group)}>
            {Object.entries(filters).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
          </select>
        </div>
        <p role="status">{query !== term ? 'Searching…' : rows.length + ' of ' + report.rows.length + ' products'}</p>
        <ul className="rounded-xl border border-white/10">{rows.slice(range.start, range.end).map(row =>
          <Product key={row.item.id} row={row} today={activity.today} />)}</ul>
        <TablePagination range={range} onChange={setPage} />
      </>}
  </section>;
}
