'use client';

import Link from 'next/link';
import { useState } from 'react';
import { priorities, rupees } from '@/lib/reminders/briefing';
import { useBriefings } from './BriefingProvider';

const button = 'min-h-11 rounded-xl border border-white/15 px-3 font-medium text-emerald-300 disabled:opacity-50';
export default function DailyBriefing() {
  const state = useBriefings();
  const [day, setDay] = useState('');
  const [confirm, setConfirm] = useState(false);
  if (!state) return null;
  const { inbox, busy, request, error } = state;
  const edition = inbox?.editions.find(e => e.day === day) ?? inbox?.editions[0];
  const alerts = edition ? priorities(edition) : [];
  return <section aria-label="Daily briefing" className="min-w-0 scroll-mt-6 space-y-3 rounded-2xl border border-emerald-400/20 bg-[#111a17] p-4 text-sm text-zinc-300 [overflow-wrap:anywhere] sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold text-white">Daily briefing</h2>
      {inbox && !inbox.enabled && <button className={button} disabled={busy} onClick={() => request('enable')}>Enable daily briefing</button>}
      {inbox?.enabled && edition && <select aria-label="Briefing date" className={button + ' bg-zinc-950'} value={edition.day} onChange={e => setDay(e.target.value)}>
        {inbox.editions.map(e => <option key={e.day} value={e.day}>{e.day}{e.read ? '' : ' · New'}</option>)}
      </select>}
    </div>
    {error && <p role="alert">{error} <button className={button} onClick={() => request('inbox')}>Retry</button></p>}
    {inbox && !inbox.enabled && <p>Get a private in-app summary of yesterday’s results and upcoming deadlines each morning. Only the owner sees it. Keeps the latest seven editions. No email or messages are sent.</p>}
    {(busy || inbox?.pending) && <p role="status">Preparing briefing…</p>}
    {inbox?.failed && <p role="alert">Delivery delayed. We’ll retry on the next check. Earlier editions are still available.</p>}
    {edition && <>
      <p>Snapshot for {edition.day} · {new Date(edition.generatedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })} IST · {edition.read ? 'Read' : 'Unread'}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-white/5 p-3">Net sales · {edition.yesterday}<strong className="block text-lg text-white">{rupees(edition.sales)}</strong>{edition.saleCount} invoices · Prior daily average {rupees(Math.round(edition.priorSales / 7))}</div>
        <div className="rounded-xl bg-white/5 p-3">Operating expenses · {edition.yesterday}<strong className="block text-lg text-white">{rupees(edition.expenses)}</strong>Prior daily average {rupees(Math.round(edition.priorExpenses / 7))}</div>
        <div className="rounded-xl bg-white/5 p-3">Collections due today<strong className="block text-lg text-white">{rupees(edition.due)}</strong>Next six days {rupees(edition.upcoming)}</div>
      </div>
      <h3 className="font-semibold text-white">Suggested actions · {alerts.length}</h3>
      {!alerts.length && <p>No alerts in this briefing’s date range.</p>}
      <ul className="divide-y divide-white/10">{alerts.map(alert => <li key={alert.title}>
        <Link href={alert.href} className="flex min-h-11 items-center justify-between gap-3 py-2 hover:underline">
          <span className={alert.urgent ? 'text-amber-200' : 'text-zinc-200'}>{alert.title}</span><span aria-hidden="true">→</span>
        </Link>
      </li>)}</ul>
      <details><summary className="cursor-pointer py-2 text-emerald-300">What’s included</summary>
        <p>General business books in IST. Net sales deduct discounts and credit notes and exclude GST. Expenses exclude stock losses. Daily averages use the seven days before yesterday, including days with no activity. Dated balances cover the past 30 days through six days ahead. Bills without dates are excluded. Expiry covers today through six days ahead. Check live records before acting.</p>
      </details>
    </>}
    {inbox?.enabled && <div className="flex flex-wrap items-center gap-3">
      {edition && !edition.read && <button disabled={busy} className={button} onClick={() => request('read', edition.day)}>Mark briefing read</button>}
      {!confirm ? <button className="min-h-11 text-zinc-400 underline" disabled={busy} onClick={() => setConfirm(true)}>Turn off briefings</button> : <>
        <span>Stop delivery and delete all saved briefings?</span>
        <button className={button} disabled={busy} onClick={() => { setConfirm(false); setDay(''); request('disable'); }}>Stop and delete</button>
        <button className={button} onClick={() => setConfirm(false)}>Cancel</button>
      </>}
    </div>}
  </section>;
}
