'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { collection, getDocsFromServer, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import { cashInputs, paise, projectCash, type Schedule } from '@/lib/reports/cashForecast';
import type { Transaction, Expense } from '@/types';
import type { CashMovement } from '@/lib/transactions/cashFlow';
import type { BankAccount } from '@/lib/banking/accounts';

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const money = (n: number) => currency.format(n / 100);
const field = 'mt-1 block w-full min-w-0 rounded-lg border border-white/15 bg-zinc-950 px-3 py-2.5 text-base text-white';
function amount(text: string) {
  if (!/^-?\d+(\.\d{1,2})?$/.test(text.trim())) throw Error('Invalid amount');
  return paise(Number(text));
}

type Props = {
  businessId: string; today: string; transactions: Transaction[]; movements: CashMovement[];
  expenses: Expense[]; accounts: BankAccount[];
};

export default function CashForecast({ businessId, today, transactions, movements, expenses, accounts }: Props) {
  const [schedules, setSchedules] = useState<Schedule[] | null>();
  const [days, setDays] = useState(30);
  const [opening, setOpening] = useState<string>();
  const [reserve, setReserve] = useState('0');
  const [percent, setPercent] = useState(100);
  const [delay, setDelay] = useState(0);
  const [overhead, setOverhead] = useState(false);
  useEffect(() => {
    let active = true;
    const ref = collection(db, 'businesses', businessId, 'recurring_schedules');
    getDocsFromServer(query(ref, where('kind', '==', 'expenses'), where('status', '==', 'active'))).then(snapshot => {
      if (active) setSchedules(snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Schedule));
    }).catch(() => { if (active) setSchedules(null); });
    return () => { active = false; };
  }, [businessId]);
  const inputs = useMemo(() => {
    if (!schedules) return schedules;
    try { return cashInputs(today, transactions, movements, expenses, schedules); }
    catch { return null; }
  }, [today, transactions, movements, expenses, schedules]);
  const start = opening ?? (accounts.length ? (accounts.reduce((n, a) => n + Math.round(a.currentBalance * 100), 0) / 100).toFixed(2) : '');
  if (inputs === undefined) return <p role="status">Loading expense schedules…</p>;
  if (!inputs) return <p role="alert">Forecast unavailable. Check your connection, invoice dates, balances and recurring expenses, then reload.</p>;
  const scenario = () => {
    try {
      const options = { days, opening: amount(start), reserve: amount(reserve), percent, delay, overhead };
      return { ...projectCash(inputs, options), stress: projectCash(inputs, { ...options, percent: 0 }) };
    } catch { return null; }
  };
  const result = scenario();
  const [prior, recent] = inputs.history.map(h => h.incoming - h.outgoing);
  const values = result ? [amount(start), ...result.daily.map(d => d.balance), amount(reserve), 0] : [0];
  const bottom = Math.min(...values), top = Math.max(...values);
  const y = (n: number) => 108 - 100 * (n - bottom) / (top - bottom || 1);
  return <div className="space-y-5 text-sm text-zinc-300 [overflow-wrap:anywhere]">
    <p>Whole business from {today}, including today. Report filters and exports below apply only to historical reports.</p>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <label>Opening cash (₹)<input className={field} inputMode="decimal" value={start}
        placeholder="Enter available funds" onChange={e => setOpening(e.target.value)} /></label>
      <label>Reserve (₹)<input className={field} inputMode="decimal" value={reserve} onChange={e => setReserve(e.target.value)} /></label>
      <label>Forecast period<select className={field} value={days} onChange={e => setDays(Number(e.target.value))}>
        {[7, 30, 90].map(d => <option key={d} value={d}>{d} days</option>)}</select></label>
      <label>Collect on dated sales<select className={field} value={percent} onChange={e => setPercent(Number(e.target.value))}>
        {[100, 90, 75, 50, 25, 0].map(n => <option key={n} value={n}>{n}%</option>)}</select></label>
      <label>Collection delay<select className={field} value={delay} onChange={e => setDelay(Number(e.target.value))}>
        {Array.from(new Set([0, 7, 14, 30, delay, inputs.lag ?? 0])).sort((a, b) => a - b).map(n => <option key={n} value={n}>{n} days</option>)}</select></label>
    </div>
    <p>Check the manually recorded bank and cash balances against available funds after today’s postings. Edits here are temporary.</p>
    {inputs.lag === null ? <p>Delay estimate needs five linked customer receipts with invoice due dates in the last 56 complete days. Found {inputs.samples}.</p>
      : <p>Typical delay across {inputs.samples} linked receipts over 56 complete days was {inputs.lag === 90 ? '90+' : inputs.lag} days.
        {' '}<button type="button" className="min-h-11 text-emerald-300 underline" onClick={() => setDelay(inputs.lag ?? 0)}>Use observed delay</button></p>}
    {inputs.validation ? <p className="text-sm text-zinc-300">Delay backtest · The older 28 days suggested {inputs.validation.expected} days late.
      Across {inputs.validation.tested} linked receipts in the next 28 days, the average absolute error was {inputs.validation.meanError.toFixed(1)} days.
      Early payments count as on time. Delays are capped at 90 days. Unpaid invoices are excluded.</p>
      : <p className="text-sm text-zinc-400">Delay backtest unavailable. Each 28-day period needs five linked receipts.</p>}
    <label className="flex items-start gap-3"><input type="checkbox" className="mt-1" checked={overhead} onChange={e => setOverhead(e.target.checked)} />
      Include other spending at the last 56 days’ pace ({money(inputs.overhead)} recorded across {inputs.sample} days). One-off costs may overstate this estimate.</label>
    {!result ? <p role="alert">Enter opening cash and a non-negative reserve in rupees, with up to two decimal places.</p> : <>
      <div role="status" className={'rounded-xl p-4 ' + (result.gap ? 'bg-amber-400/10 text-amber-200' : 'bg-emerald-400/10 text-emerald-200')}>
        <p className="font-semibold">{result.gap ? 'First below reserve on ' + result.first + ' · Peak gap ' + money(result.gap) : 'Projected cash stays at or above reserve'}</p>
        <p>Lowest balance {money(result.low)} on {result.lowDate}.</p>
        {result.gap > 0 && <p>Confirm receipts or defer payments before the shortfall.
          {inputs.overdue > 0 && ' Even if all overdue sales arrive in time, the remaining gap would be ' + money(Math.max(0, result.gap - inputs.overdue)) + '.'}</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {([['Cash in', result.incoming], ['Cash out', result.outgoing], ['Net change', result.net], ['Closing cash', result.balance]] as const)
          .map(([label, n]) => <div key={label} className="rounded-xl bg-white/5 p-4">{label}<strong className="block text-lg text-white">{money(n)}</strong></div>)}
      </div>
      <figure>
        <figcaption className="flex flex-wrap justify-between gap-2"><span className="text-emerald-300">Daily closing cash</span><span className="text-amber-300">Dashed line · reserve</span></figcaption>
        <svg viewBox="0 0 600 116" preserveAspectRatio="none" className="my-2 h-36 w-full" role="img" aria-label="Projected cash versus reserve. Daily figures below.">
          <path d={'M0 ' + y(amount(reserve)) + ' h600'} stroke="#fbbf24" strokeDasharray="6 5" fill="none" />
          <polyline points={values.slice(0, days + 1).map((v, i) => (600 * i / days) + ',' + y(v)).join(' ')} fill="none" stroke="#34d399" strokeWidth="3" />
        </svg>
        <div className="flex justify-between"><span>Opening</span><span>{result.daily[days - 1].date}</span></div>
      </figure>
      <p>Expected customer collections {money(result.sales)} · Supplier bills {money(result.bills)} · Recurring expenses {money(result.recurring)} · Other spending estimate {money(result.expenses)}.</p>
      <p>Future recorded cash movements add {money(result.incoming - result.sales)} in and {money(result.outgoing - result.bills - result.recurring - result.expenses)} out.</p>
      <p className="rounded-xl border border-white/10 p-3">If no additional invoice payments arrive, closing cash would be {money(result.stress.balance)} and the peak reserve gap would be {money(result.stress.gap)}.</p>
      <details><summary className="cursor-pointer py-2 text-emerald-300">Daily cash breakdown</summary>
        <div className="max-h-80 overflow-auto"><table className="w-full whitespace-nowrap text-right text-xs">
          <thead><tr>{['Date','In','Out','Closing'].map(h => <th key={h} className="p-2">{h}</th>)}</tr></thead>
          <tbody>{result.daily.map(d => <tr key={d.date} className="border-t border-white/10">
            <td className="p-2">{d.date}</td><td>{money(d.received)}</td><td>{money(d.paid)}</td>
            <td className={d.balance < amount(reserve) ? 'text-amber-300' : ''}>{money(d.balance)}</td>
          </tr>)}</tbody></table></div>
      </details>
    </>}
    <div className="space-y-2 border-t border-white/10 pt-4">
      <h3 className="font-semibold text-white">What needs attention</h3>
      <p>Excluded customer balances · {money(inputs.overdue)} overdue and {money(inputs.undated)} without due dates. <Link className="text-emerald-300" href="/sales/collections">Review collections →</Link></p>
      <p>Due immediately · {money(inputs.immediate)} in overdue or undated bills and {money(inputs.backlog)} in pending recurring costs. <Link className="text-emerald-300" href="/purchases">Check bills →</Link></p>
      <p>Net cash movement over the last 28 complete days was {money(recent)}, compared with {money(prior)} in the preceding 28 days.</p>
      <details><summary className="cursor-pointer py-2 text-emerald-300">How this estimate works</summary>
        <p>Uses open invoices after payments and returns, recorded future cash movements and active expense schedules by calendar date. Missing supplier dates use the bill date or today, whichever is later. The optional spending estimate excludes recurring entries and their active templates. It can overlap future discretionary costs. Delay uses the upper median of linked collections, counting early payments as zero days and capping delays at 90. Unpaid invoices are absent from that sample. Daily balances net receipts and payments. New sales, unbilled orders, opening party balances and unrecorded costs are excluded. Reload after updating your records.</p>
      </details>
    </div>
  </div>;
}
