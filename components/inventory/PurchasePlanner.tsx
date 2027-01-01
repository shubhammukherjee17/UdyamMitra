'use client';

import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { auth } from '@/lib/firebase/config';
import { usePermission } from '@/hooks/useAuth';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { itemDisplayName } from '@/lib/inventory/catalog';
import { catalogSearch } from '@/lib/inventory/search';
import { defaults, mergeSupply, purchasePlan, type Supply, type SupplyPage, type ForecastPolicy } from '@/lib/inventory/replenishment';
import { expectedUnits } from '@/lib/inventory/forecast';
import type { Insight } from '@/lib/inventory/monitor';
import { addCalendarDays } from '@/lib/recurring/schedule';
import { pageWindow } from '@/lib/workspace/pagination';
import { TablePagination } from '@/components/ui/TablePagination';
import SupplierComparison from '@/components/inventory/SupplierComparison';
import type { Quote } from '@/lib/inventory/suppliers';

const OrderForm = dynamic(() => import('@/components/purchases/PurchaseOrderForm'));
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const fields = [['lead', 'Supplier lead days'], ['safety', 'Safety days'], ['cycle', 'Days between orders']] as const;
const input = 'min-w-0 w-full rounded-xl border border-white/15 bg-zinc-950 p-3 text-base';
const action = 'rounded-xl bg-brand-primary px-4 min-h-11 font-semibold text-black disabled:opacity-50';

async function outstanding(businessId: string, today: string, signal: AbortSignal) {
  const supply = new Map<string, Supply>();
  let after: SupplyPage['next'];
  do {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error();
    const response = await fetch('/api/inventory/monitor', {
      method: 'POST', signal, body: JSON.stringify({ businessId, after, orders: true }),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    });
    if (!response.ok) throw new Error();
    const page: SupplyPage = await response.json();
    signal.throwIfAborted();
    if (today !== page.today) throw new Error();
    for (const [id, delta] of page.entries) mergeSupply(supply, id, delta);
    after = page.next;
  } while (after);
  return supply;
}

export default function PurchasePlanner({ rows, businessId, today, forecast }: { rows: Insight[]; businessId: string; today: string; forecast?: ForecastPolicy }) {
  const canCompare = usePermission('parties');
  const edit = usePermission('purchases', 'edit');
  const items = useMasterDataStore(s => s.items);
  const [supply, setSupply] = useState<Map<string, Supply> | null>();
  const [policy, setPolicy] = useState(defaults);
  const [dirty, setDirty] = useState(false);
  const [term, setTerm] = useState('');
  const query = useDeferredValue(term);
  const [filter, setFilter] = useState('buy');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState(new Set<string>());
  const [ordering, setOrdering] = useState<boolean | Quote>(false);
  const quote = typeof ordering === 'object' && canCompare ? ordering : undefined;
  useEffect(() => {
    const controller = new AbortController();
    outstanding(businessId, today, controller.signal).then(data => {
      if (!controller.signal.aborted) setSupply(data);
    }).catch(() => { if (!controller.signal.aborted) setSupply(null); });
    return () => controller.abort();
  }, [businessId, today]);

  const plan = useMemo(() => {
    if (!supply) return supply;
    try { return purchasePlan(rows, supply, policy, forecast); }
    catch { return null; }
  }, [rows, supply, policy, forecast]);
  const visible = useMemo(() => {
    const hits = query.trim() && new Set(catalogSearch(items)(query));
    return plan?.lines.filter(line => (!hits || hits.has(line.row.item)) &&
      (filter === 'buy' ? line.quantity > 0 : filter === 'follow' ? line.overdue > 0 :
        filter === 'review' ? line.reason : filter === 'later' ? !line.quantity && line.days !== null : true)) ?? [];
  }, [items, query, filter, plan]);
  const byItem = useMemo(() => plan && new Map(plan.lines.filter(line => line.quantity).map(line => [line.row.item.id, line])), [plan]);
  const chosen = Array.from(selected).flatMap(id => byItem?.get(id) ?? []);
  const selectedCents = chosen.reduce((sum, line) => sum + (line.cents ?? 0), 0);
  const range = pageWindow(visible.length, page);
  if (plan === null) return <p role="alert">Cannot verify the purchase plan. Refresh outlook to retry.</p>;
  if (!plan) return <p role="status">Checking outstanding orders…</p>;
  if (edit && (ordering === true || quote) && chosen.length) return <OrderForm plan={{
    vendorId: quote?.id, cancel: () => setOrdering(false), dueDate: addCalendarDays(today, policy.lead),
    items: chosen.map(({ row: { item }, quantity }) => ({
      itemId: item.id, name: itemDisplayName(item), unit: item.unit, quantity, rate: quote?.rates.get(item.id)?.rate ?? (item.purchasePrice || 0),
      discount: 0, taxRate: item.taxRate, taxAmount: 0, totalAmount: 0, netAmount: 0,
    })),
  }} />;

  return <div className="space-y-4">
    <h3 className="text-lg font-semibold text-white">Purchase plan · {today}</h3>
    {forecast && <p className="rounded-xl bg-emerald-400/10 p-3 text-emerald-200">Forecast mode · Limited history and batches expiring within the planning period need manual review.</p>}
    <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 items-end" onChange={() => setDirty(true)}
      onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setPolicy({ lead: Number(data.get('lead')), safety: Number(data.get('safety')), cycle: Number(data.get('cycle')) });
        setDirty(false); setSelected(new Set()); setPage(0);
      }}>
      {fields.map(([name, label]) => <label key={name}>{label}
        <input className={input} name={name} type="number" min={name === 'cycle' ? 1 : 0} max={365} defaultValue={policy[name]} required />
      </label>)}
      <button className={action}>Update plan</button>
    </form>
    <details className="text-zinc-400">
      <summary className="cursor-pointer text-zinc-200">How quantities and costs are estimated</summary>
      <p>{forecast ? 'We project net sales using the method shown in Demand forecast.' : 'We use sales less returns over 30 days.'} Reorder when on hand plus outstanding orders reaches the higher of your minimum stock or demand during lead and safety days. We aim for that level plus one buying cycle. {!forecast && 'Without net demand we only refill to the minimum.'}</p>
      <p>We count unreceived quantities on sent and partially billed orders across all locations, even if late. Confirm arrival dates before relying on them. Whole pieces and boxes round up. Estimates include catalog tax at current purchase prices and exclude freight and discounts.</p>
      <p>Settings apply to this session. Refresh outlook after external changes. Review new products, batches and seasonal demand manually.</p>
    </details>
    {dirty ? <p role="status">Update the plan to use these settings. This clears your selection.</p> : <>
      <div className="rounded-xl border border-white/10 bg-white/[.03] p-4 space-y-1">
        <p className="text-lg font-semibold text-white">{plan.buy} to buy · {currency.format(plan.total / 100)} estimated</p>
        {!!plan.missing && <p className="text-amber-300">{plan.missing} excluded from cost pending price or tax review</p>}
        <p>{plan.review} to review · {plan.follow} with overdue deliveries</p>
        <Link className="underline" href="/purchases/orders" prefetch={false}>Check open orders</Link>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <input className={input} type="search" aria-label="Search purchase plan" placeholder="Product or barcode" value={term}
          onChange={e => { setTerm(e.target.value); setPage(0); }} />
        <select aria-label="Purchase plan filter" className={input} value={filter} onChange={e => { setFilter(e.target.value); setPage(0); }}>
          <option value="buy">Buy now</option><option value="later">Upcoming</option><option value="follow">Overdue deliveries</option>
          <option value="review">Review stock or receipts</option><option value="all">All products</option>
        </select>
      </div>
      {(edit || canCompare) && <div className="flex flex-wrap items-center gap-3">
        {edit && <button className={action} disabled={!chosen.length} onClick={() => setOrdering(true)}>Review order ({chosen.length}/100)</button>}
        <span aria-live="polite">Selected {currency.format(selectedCents / 100)}{chosen.some(line => line.cents === null) && ' plus unpriced items'}</span>
      </div>}
      {canCompare && <SupplierComparison key={JSON.stringify(chosen.map(line => [line.row.item.id, line.quantity]))}
        businessId={businessId} today={today} selected={chosen} edit={edit} review={setOrdering} />}
      {!visible.length && <p>No products match this view.</p>}
      <ul>{visible.slice(range.start, range.end).map(({ row, quantity, days, incoming, overdue, reason, cents }) => {
        const { item, onHand } = row;
        const name = itemDisplayName(item);
        return <li key={item.id} className="grid gap-2 border-t border-white/10 py-4 sm:grid-cols-2 [overflow-wrap:anywhere]">
          <div>
            <label className="font-semibold text-white">{(edit || canCompare) && quantity > 0 && <input className="mr-3 size-5 align-middle" type="checkbox"
              checked={selected.has(item.id)} disabled={!selected.has(item.id) && selected.size >= 100}
              onChange={e => {
                const next = new Set(selected);
                if (e.target.checked) next.add(item.id); else next.delete(item.id);
                setSelected(next);
              }} />}{name}</label>
            <p>{onHand} on hand · {incoming} incoming · {item.unit}</p>
            {!!overdue && <p className="text-amber-300">{overdue} overdue · Confirm delivery</p>}
          </div>
          <div>{reason || (quantity ? <>
            <p className="font-semibold text-white">Buy {quantity} {item.unit} now</p>
            <p>{cents === null ? 'Confirm price and tax' : currency.format(cents / 100)}</p>
            {(forecast ? forecast.models.has(item.id) && row.onHand * 1000000 < expectedUnits(forecast.models.get(item.id)!, policy.lead)
              : row.days !== null && row.days < policy.lead) && <p className="text-amber-300">Check supply before delivery</p>}
          </> : days === null ? 'No current need' : days > 365 ? 'Reorder beyond one year' : 'Order by ' + addCalendarDays(today, days))}</div>
        </li>;
      })}</ul>
      <TablePagination range={range} onChange={setPage} />
    </>}
  </div>;
}
