'use client';

import { useDeferredValue, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { itemDisplayName } from '@/lib/inventory/catalog';
import { catalogSearch } from '@/lib/inventory/search';
import { stockScale } from '@/lib/inventory/stock';
import { forecastModels, forecastReport } from '@/lib/inventory/forecast';
import type { Movement, Insight } from '@/lib/inventory/monitor';
import { addCalendarDays } from '@/lib/recurring/schedule';
import { TablePagination } from '@/components/ui/TablePagination';
import { pageWindow } from '@/lib/workspace/pagination';

const Planner = dynamic(() => import('@/components/inventory/PurchasePlanner'));
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const quantity = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 6 });
const labels = { shortages: 'Stock gaps', expiry: 'Check expiry', excess: 'Surplus', review: 'Needs review' };
type Filter = keyof typeof labels | 'all';
type Line = ReturnType<typeof forecastReport>['lines'][number];

function Product({ line, today }: { line: Line; today: string }) {
  const { row, model, days, gap, risk, expiryAlert, demand, surplus, issue, cost } = line;
  const { item } = row;
  const units = (n: number) => quantity.format(n / stockScale) + ' ' + item.unit;
  return <li className="grid gap-3 border-t border-white/10 py-4 md:grid-cols-3 [overflow-wrap:anywhere]">
    <div>
      <Link href={'/inventory?record=' + encodeURIComponent(item.id)} prefetch={false} className="font-semibold text-white hover:underline">
        {itemDisplayName(item)}
      </Link>
      <p className="text-zinc-400">{issue || quantity.format(row.onHand) + ' ' + item.unit + ' on hand'}</p>
      {item.batchExpiry && <p>Batch expiry {item.batchExpiry}</p>}
    </div>
    {model && demand !== null ? <div>
      <p className="font-semibold">Expected demand {units(demand)}</p>
      <p className="text-zinc-400">{model.method} · {model.active}/8 active weeks</p>
      <details>
        <summary className="cursor-pointer py-1 text-emerald-300">Demand history</summary>
        <p>Last 28 days {units(model.recent)} · Prior 28 days {units(model.previous)}</p>
        <p>{model.error === null ? 'Too little earlier history to compare methods.' :
          '14-day check · Average daily miss ' + quantity.format(model.error) + ' ' + item.unit}</p>
      </details>
    </div> : <p>{issue ? 'Resolve this record before forecasting.' : 'Insufficient recent sales to estimate demand.'}</p>}
    <div className="space-y-1">
      {expiryAlert && <p className="text-amber-200">{line.remaining < 0 ? 'Expired · Segregate stock' :
        line.remaining === 0 ? 'Expires today · Inspect batch' : 'Review this batch first'}
        {risk > 0 && ' · ' + units(risk) + ' at risk'}</p>}
      {days !== null && !risk && <p className="text-amber-200">{days === 0 ? 'No projected usable stock' :
        'Estimated depletion ' + addCalendarDays(today, days)}</p>}
      {gap > 0 && <p>Short by {units(gap)} · Check incoming orders</p>}
      {surplus > 0 && <p>{units(surplus)} above demand and minimum · Review planned purchases</p>}
      {(risk > 0 || surplus > 0) && <p className="text-zinc-400">{cost === null ? 'Cost unavailable' : money.format(cost / 100) + ' at cost'}</p>}
      {!issue && !model && !expiryAlert && <p>Check sales history and minimum stock.</p>}
      {model && days === null && !expiryAlert && !surplus && <p>Stock covers projected demand.</p>}
    </div>
  </li>;
}

type Props = { rows: Insight[]; movements: Map<string, Movement>; today: string; businessId: string; canPlan: boolean };

export default function DemandForecast({ rows, movements, today, businessId, canPlan }: Props) {
  const items = useMasterDataStore(s => s.items);
  const [horizon, setHorizon] = useState(30);
  const [filter, setFilter] = useState<Filter>('all');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(0);
  const [planning, setPlanning] = useState(false);
  const query = useDeferredValue(term);
  const forecast = useMemo(() => {
    try { return { models: forecastModels(rows, movements), today }; }
    catch { return null; }
  }, [rows, movements, today]);
  const report = useMemo(() => {
    if (!forecast) return null;
    try { return forecastReport(rows, forecast.models, today, horizon); }
    catch { return null; }
  }, [forecast, rows, today, horizon]);
  const visible = useMemo(() => {
    const selected = query.trim() && new Set(catalogSearch(items)(query));
    return report?.lines.filter(line => (!selected || selected.has(line.row.item)) &&
      (filter === 'shortages' ? line.gap > 0 : filter === 'expiry' ? line.expiryAlert :
        filter === 'excess' ? line.surplus > 0 : filter === 'review' ? !line.model : true)) ?? [];
  }, [filter, query, items, report]);
  const range = pageWindow(visible.length, page);
  if (!forecast || !report) return <p role="alert">Forecast unavailable. Check transaction quantities and refresh the outlook.</p>;
  if (planning && canPlan) return <>
    <button className="min-h-11 text-emerald-300" onClick={() => setPlanning(false)}>← Back to demand forecast</button>
    <Planner rows={rows} businessId={businessId} today={today} forecast={forecast} />
  </>;
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="text-lg font-semibold">Demand through {addCalendarDays(today, horizon)}</h3>
      <select aria-label="Forecast horizon" className="rounded-xl bg-zinc-950 border border-white/15 p-3 text-base"
        value={horizon} onChange={e => { setHorizon(Number(e.target.value)); setPage(0); }}>
        {[7, 30, 90].map(days => <option key={days} value={days}>Next {days} days</option>)}
      </select>
    </div>
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      {(Object.keys(labels) as (keyof typeof labels)[]).map(key => <button key={key} aria-pressed={filter === key}
        onClick={() => { setFilter(filter === key ? 'all' : key); setPage(0); setTerm(''); }}
        className="rounded-xl border border-white/10 bg-white/[.03] p-3 text-left aria-pressed:border-brand-primary">
        <span className="block text-xl font-semibold text-white">{report[key]}</span>{labels[key]}
      </button>)}
    </div>
    <div className="space-y-1 rounded-xl bg-white/[.04] p-4">
      <p>Surplus at cost <strong>{money.format(report.tied / 100)}</strong></p>
      <p>Expiry exposure <strong>{money.format(report.exposed / 100)}</strong></p>
      {!!report.missing && <p>{report.missing} products excluded from values due to missing or invalid costs.</p>}
      <p className="text-zinc-400">Estimates for all products before incoming orders. An expiring batch can also have a stock gap.</p>
    </div>
    <details>
      <summary className="cursor-pointer text-emerald-300">How forecasts work</summary>
      <p className="mt-2">From tomorrow, using completed days through {addCalendarDays(today, -1)} IST. We compare 4-week and 8-week averages and weekly selling patterns on the latest 14 days. Lowest average absolute daily error wins. With limited earlier history we use the 8-week average.</p>
      <p>We need positive net sales in 4 of 8 weeks, the last 28 days and the full 56 days. Returns reduce demand. Missing days count as zero. Stockouts, annual festivals and promotions can distort estimates.</p>
      <p>We count stock through the recorded expiry date and flag expected leftovers. With sparse history, future expiry needs inspection and has no value estimate. Surplus is above projected demand and minimum stock. Values use catalog purchase prices.</p>
    </details>
    {canPlan && <button className="min-h-11 rounded-xl bg-brand-primary px-4 font-semibold text-black" onClick={() => setPlanning(true)}>Plan with forecast</button>}
    <input aria-label="Search demand forecast" type="search" value={term} placeholder="Search products or barcodes"
      className="w-full min-w-0 rounded-xl border border-white/15 bg-transparent p-3 text-base"
      onChange={e => { setTerm(e.target.value); setPage(0); }} />
    <p role="status">{query !== term ? 'Searching…' : visible.length + ' of ' + rows.length + ' products · ' + (filter === 'all' ? 'All' : labels[filter])}</p>
    <ul>{visible.slice(range.start, range.end).map(line => <Product key={line.row.item.id} line={line} today={today} />)}</ul>
    <TablePagination range={range} onChange={setPage} />
  </div>;
}
