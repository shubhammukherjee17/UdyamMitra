'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { approvalsFetch } from '@/lib/approvals/client';
import { categories, compareClose, type dailyReview, type Category } from '@/lib/workspace/daily';

const formatINR = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
export const rupees = (paise: number) => formatINR.format(paise / 100);
export const panel = 'min-w-0 rounded-2xl border border-white/10 bg-[#191c19] p-4 sm:p-5';
export const action = 'inline-flex min-h-11 items-center justify-center rounded-xl border border-white/15 px-3 text-sm font-medium hover:bg-white/10 disabled:opacity-40';
const label = 'grid min-w-0 gap-2 text-sm text-zinc-300';

export function Decisions({ businessId }: { businessId: string }) {
  const [count, setCount] = useState('Checking…');
  useEffect(() => {
    const controller = new AbortController();
    void approvalsFetch<{ pending: number; more: boolean }>(new URLSearchParams({ businessId, tab: 'summary' }), controller.signal)
      .then(data => { if (!controller.signal.aborted) setCount(data.more ? '10+' : String(data.pending)); })
      .catch(() => { if (!controller.signal.aborted) setCount('Check queue'); });
    return () => controller.abort();
  }, [businessId]);
  return <Link href="/approvals?tab=pending" prefetch={false} className="flex min-h-12 items-center justify-between gap-2 text-sm">
    <span>Pending approvals</span><strong className="text-emerald-300">{count} ›</strong>
  </Link>;
}

export function ReviewDialog({ selected, group, offset, move, close }: {
  selected: Category; group: ReturnType<typeof dailyReview>[Category]; offset: number;
  move: (offset: number) => void; close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => { if (list.current) list.current.scrollTop = 0; }, [offset]);

  return <dialog ref={dialog} onCancel={close} aria-labelledby="review-title"
    className="m-auto w-[min(94vw,34rem)] rounded-2xl border border-zinc-700 bg-zinc-950 p-5 text-white backdrop:bg-black/75">
    <div className="flex items-center justify-between gap-3">
      <h2 id="review-title" className="text-lg font-semibold">{categories[selected]}</h2>
      <button className={action} onClick={close}>Close</button>
    </div>
    <p className="my-3 text-sm text-zinc-400">{group.count} records {selected !== 'stock' && !group.incomplete && ' · ' + rupees(group.paise)}</p>
    {group.incomplete && <p role="alert">Some amounts could not be verified. Review the ledger before acting.</p>}
    {!group.count && !group.incomplete && <p>No matching entries.</p>}
    <div ref={list} className="max-h-[52dvh] divide-y divide-white/10 overflow-auto">
      {group.rows.map((row, i) => <Link key={offset + i} prefetch={false} onClick={close} href={row.href}
        className="flex min-h-14 flex-wrap items-center justify-between gap-2 py-3 text-sm hover:text-emerald-300">
        <span className="min-w-0 break-words">{row.title}<span className="block text-xs text-zinc-400">{row.detail}</span></span>
        <strong>{row.value !== null && rupees(row.value)} ›</strong>
      </Link>)}
    </div>
    {(offset > 0 || group.count > 20) && <div className="mt-3 flex items-center justify-between gap-2">
      <button className={action} disabled={!offset} onClick={() => move(Math.max(0, offset - 20))}>Previous</button>
      <span aria-live="polite">{offset / 20 + 1} / {Math.ceil(group.count / 20)}</span>
      <button className={action} disabled={offset + 20 >= group.count} onClick={() => move(offset + 20)}>Next</button>
    </div>}
  </dialog>;
}

export function ClosingCheck({ net, day, reports, banking }: { net: number | null; day: string; reports: boolean; banking: boolean }) {
  const [opening, setOpening] = useState('');
  const [closing, setClosing] = useState('');
  const result = net === null ? null : compareClose(opening, closing, net);
  return <details className={panel} id="closing-check">
    <summary className="cursor-pointer text-lg font-semibold text-white">Check the day’s closing balance</summary>
    <p className="mt-3 text-sm text-zinc-300">Compare operating receipts and payments on {day} with your combined cash and bank balances. Include the same accounts on both sides. Review loans, deposits, drawings and any missing entries separately.</p>
    {net === null ? <p className="mt-3 text-amber-200">Complete sales, purchases and expense records are required.</p> : <>
      <div className="my-4 grid gap-4 sm:grid-cols-2">
        <label className={label}>Opening total (₹)
          <input className="min-w-0 rounded-lg border border-white/15 bg-black/30 p-3 text-base" inputMode="decimal" value={opening} onChange={e => setOpening(e.target.value)} />
        </label>
        <label className={label}>Actual closing total (₹)
          <input className="min-w-0 rounded-lg border border-white/15 bg-black/30 p-3 text-base" inputMode="decimal" value={closing} onChange={e => setClosing(e.target.value)} />
        </label>
      </div>
      <div role="status" className="space-y-1 text-sm">
        <p>Net operating movement <strong>{rupees(net)}</strong></p>
        {result ? <>
          <p>Expected closing total <strong>{rupees(result.expected)}</strong></p>
          <p className={result.difference ? 'text-amber-300' : 'text-emerald-300'}>{result.difference
            ? 'Actual balance is ' + rupees(Math.abs(result.difference)) + (result.difference > 0 ? ' higher' : ' lower')
            : 'Balances match'}</p>
        </> : opening && closing && <p>Use amounts without commas and up to two decimal places.</p>}
      </div>
      <p className="mt-3 text-xs text-zinc-400">This check stays on this screen. It makes no entries and does not lock the books.</p>
    </>}
    <div className="mt-4 flex flex-wrap gap-2">
      {reports && <Link className={action} href="/reports?view=day_book">Open today’s Day Book</Link>}
      {banking && <Link className={action} href="/banking">Review bank accounts</Link>}
      {net !== null && <button className={action} onClick={() => { setOpening(''); setClosing(''); }}>Clear amounts</button>}
    </div>
  </details>;
}
