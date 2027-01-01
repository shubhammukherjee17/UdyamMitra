'use client';

import { useEffect, useRef, useState } from 'react';
import { auth } from '@/lib/firebase/config';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { itemDisplayName } from '@/lib/inventory/catalog';
import type { Recommendation } from '@/lib/inventory/replenishment';
import { compareSuppliers, mergeEvidence, type History, type Quote, type SupplierPage } from '@/lib/inventory/suppliers';

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const button = 'min-h-11 rounded-xl border border-white/20 px-4 py-2 font-semibold hover:bg-white/5 disabled:opacity-50';

type Props = {
  businessId: string; today: string; selected: Recommendation[]; edit: boolean; review: (quote: Quote) => void;
};

export default function SupplierComparison({ businessId, today, selected, edit, review }: Props) {
  const [report, setReport] = useState<{ quotes: Quote[]; skipped: number }>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function compare() {
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    const { signal } = controller;
    setBusy(true); setReport(undefined); setFailed(false); setCount(0); setPage(0);
    try {
      const units = new Map(selected.map(({ row: { item } }) => [item.id, item.unit.trim().toUpperCase()]));
      const products = [...units.keys()];
      const history: History = new Map();
      let after: SupplierPage['next'], skipped = 0;
      do {
        const token = await auth.currentUser?.getIdToken();
        if (!token) throw new Error();
        const response = await fetch('/api/inventory/monitor', {
          method: 'POST', signal, body: JSON.stringify({ businessId, products, after }),
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        });
        if (!response.ok) throw new Error();
        const batch: SupplierPage = await response.json();
        signal.throwIfAborted();
        if (batch.today !== today) throw new Error();
        skipped += mergeEvidence(history, batch, units);
        setCount(n => n + batch.count);
        after = batch.next;
      } while (after);
      const store = useMasterDataStore.getState();
      if (store.businessId !== businessId || !store.dataReady) throw new Error();
      setReport({ quotes: compareSuppliers(history, selected, store.parties), skipped });
    } catch {
      if (!signal.aborted) setFailed(true);
    } finally { if (!signal.aborted) setBusy(false); }
  }

  const limit = 5;
  const start = page * limit;
  return <section aria-label="Supplier comparison" className="space-y-3">
    <button type="button" className={button} disabled={busy || !selected.length} onClick={compare}>
      {report ? 'Refresh supplier prices' : 'Compare suppliers'}
    </button>
    {busy && <p role="status">Checking 180 days of purchase history… {count} records read</p>}
    {failed && <p role="alert">Supplier comparison unavailable. Refresh the outlook and retry.</p>}
    {report && <div className="rounded-2xl border border-white/10 bg-white/[.025] p-4 space-y-3">
      <h4 className="text-base font-semibold text-white">Supplier estimates · {report.quotes.length} with purchase history</h4>
      <p className="text-zinc-400">Last 180 days. Prices use the latest purchase day for each product, weighted by quantity after discounts. Totals use current tax rates and exclude freight. Confirm rates, quantities and delivery before ordering.</p>
      {!!report.skipped && <p className="text-amber-200">{report.skipped} lines excluded for returns, missing or inconsistent prices, or different units.</p>}
      {!report.quotes.length ? <p>No comparable bills from saved vendors. You can still use catalog prices.</p>
        : report.quotes[0].total === null && <p>No supplier has prices for every selected product. Partial estimates are excluded from ranking.</p>}
      {report.quotes.slice(start, start + limit).map(quote => {
        const best = quote.total !== null && quote.total === report.quotes[0].total;
        return <article key={quote.id} className="space-y-2 border-t border-white/10 pt-4 [overflow-wrap:anywhere]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h5 className="font-semibold text-white">{quote.name}</h5>
            {best && <span className="text-emerald-300">Lowest complete estimate</span>}
          </div>
          {quote.total === null ? <p>Partial history · {quote.rates.size} of {selected.length} products</p>
            : <p className="font-semibold">{money.format(quote.total / 100)} including tax
              {quote.difference === null ? ' · Catalog total unavailable' : quote.difference === 0 ? ' · Matches catalog' :
                ' · ' + money.format(Math.abs(quote.difference) / 100) + (quote.difference > 0 ? ' below catalog' : ' above catalog')}</p>}
          <p className="text-zinc-400">{quote.completed ? quote.onTime + ' of ' + quote.completed + ' completed orders fully billed by due date' : 'No comparable completed orders'}</p>
          <details>
            <summary className="cursor-pointer py-2 text-emerald-300">Unit prices before tax</summary>
            {selected.map(({ row: { item } }) => {
              const sample = quote.rates.get(item.id);
              return <p key={item.id} className="py-1">{itemDisplayName(item)} · {sample
                ? money.format(sample.rate) + '/' + item.unit + ' on ' + sample.date +
                  (sample.previous !== undefined ? ' · Previously ' + money.format(sample.previous) : '')
                : 'No matching price'}</p>;
            })}
          </details>
          {edit && quote.total !== null && <button type="button" className={button}
            onClick={() => review(quote)}>Review order with {quote.name}</button>}
        </article>;
      })}
      {report.quotes.length > limit && <div className="flex flex-wrap gap-2">
        <button className={button} disabled={!page} onClick={() => setPage(page - 1)}>Previous suppliers</button>
        <button className={button} disabled={start + limit >= report.quotes.length} onClick={() => setPage(page + 1)}>Next suppliers</button>
      </div>}
    </div>}
  </section>;
}
