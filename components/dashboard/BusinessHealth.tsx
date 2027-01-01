'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { collection, getDocsFromServer, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import { businessHealth, type HealthInput, type Level } from '@/lib/workspace/businessHealth';
import type { Schedule } from '@/lib/reports/cashForecast';

const colors: Record<Level, string> = {
  urgent: 'text-red-300', watch: 'text-amber-200', clear: 'text-emerald-300',
  invalid: 'text-amber-200', missing: 'text-zinc-400',
};
const labels = { urgent: 'Act now', watch: 'Watch', clear: 'On track', invalid: 'Check records', missing: 'Not scored' };

export default function BusinessHealth({ businessId, today, records, movements, expenses, items, opening }:
  Omit<HealthInput, 'schedules'> & { businessId: string }) {
  const [schedules, setSchedules] = useState<Schedule[] | null>();
  useEffect(() => {
    let active = true;
    const ref = collection(db, 'businesses', businessId, 'recurring_schedules');
    getDocsFromServer(query(ref, where('kind', '==', 'expenses'), where('status', '==', 'active')))
      .then(snapshot => {
        if (active) setSchedules(snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }) as Schedule));
      }).catch(() => { if (active) setSchedules(null); });
    return () => { active = false; };
  }, [businessId]);
  const report = useMemo(() => {
    if (schedules === undefined) return;
    try { return businessHealth({ today, records, movements, expenses, items, opening, schedules }); }
    catch { return null; }
  }, [today, records, movements, expenses, items, opening, schedules]);
  if (report === undefined) return <p className="text-sm text-zinc-400">Checking business health…</p>;
  if (!report) return <p role="alert">Business health unavailable. Check records and refresh.</p>;
  const { score, coverage, alerts, invalid, urgent, signals } = report;
  const color = urgent ? 'text-red-300' : alerts.length ? 'text-amber-200' : score === null ? 'text-zinc-300' : 'text-emerald-300';
  const status = urgent ? 'Action needed' : invalid ? 'Check records' : alerts.length ? 'Watch closely' :
    score === null ? 'Building history' : 'On track';
  return <section aria-label="Business health" className="min-w-0 rounded-2xl border border-white/10 bg-[#151a18] p-4 text-sm text-zinc-300 [overflow-wrap:anywhere] sm:p-5">
    <div className="grid gap-4 lg:grid-cols-[minmax(220px,1fr)_2fr]">
      <div>
        <h2 className="text-lg font-semibold text-white">Business health</h2>
        <div className={'mt-2 flex flex-wrap items-center gap-3 ' + color}>
          {score !== null && <strong className="text-3xl tabular-nums">{score}<span className="text-base">/100</span></strong>}
          <span className="font-semibold">{status}</span>
        </div>
        {score !== null && <div className="mt-3 h-1.5 overflow-hidden rounded bg-white/10">
          <div className="h-full rounded bg-current" style={{ width: score + '%', color: urgent ? '#fca5a5' : alerts.length ? '#fde68a' : '#6ee7b7' }} />
        </div>}
        <p className="mt-3">{coverage} of 5 areas assessed · {today}</p>
        {score === null && <p className="mt-1 text-zinc-400">{invalid ? 'Score paused until flagged records are checked.' :
          'A score needs recent activity and at least three assessable areas.'}</p>}
      </div>
      <div>
        <h3 className="font-semibold text-white">Today’s priorities · {alerts.length}</h3>
        {!alerts.length && <p className="mt-2">No warnings in assessed areas. Check any unscored areas below.</p>}
        <ol className="divide-y divide-white/10">{alerts.slice(0, 2).map(s =>
          <li key={s.area} className="py-2">
            <p className={'font-medium ' + colors[s.level]}>{labels[s.level]} · {s.name}</p>
            <p>{s.message}</p>
            <Link className="inline-flex min-h-11 items-center font-medium text-emerald-300" href={s.href}>{s.action} →</Link>
          </li>)}</ol>
      </div>
    </div>
    <details className="mt-3 border-t border-white/10">
      <summary className="cursor-pointer py-3 font-medium text-emerald-300">{alerts.length > 2 ? 'See ' + (alerts.length - 2) + ' more warnings and all checks' : 'See all checks and scoring rules'}</summary>
      <div className="grid gap-3 md:grid-cols-2">
        {signals.map(s => <div key={s.area} className="rounded-xl bg-white/[.04] p-3">
          <div className="flex flex-wrap justify-between gap-1"><strong className="text-white">{s.name} · {s.weight}%</strong>
            <span className={colors[s.level]}>{labels[s.level]}</span></div>
          <p className="mt-1">{s.message}</p>
          <Link className="inline-flex min-h-11 items-center text-emerald-300" href={s.href}>{s.action} →</Link>
        </div>)}
      </div>
      <div className="mt-4 space-y-2 text-xs leading-5 text-zinc-400">
        <p>Owner planning guide for the general books. On track earns full weight, Watch half and Act now zero. Missing areas are excluded and remaining weights rescaled. An urgent warning caps the score at 49. Invalid inputs pause it.</p>
        <p>Cash uses manually recorded balances, open bills, active scheduled expenses and recorded future movements over 30 days. Dated receipts use the observed delay when available. Negative cash is urgent. A gap without additional collections or a pending schedule is a watch.</p>
        <p>Overdue balances at or above 25% of open sales are urgent. Any overdue or undated receivables or a typical delay of at least seven days trigger a watch.</p>
        <p>Profit and spending compare the last 30 days including today with the previous 30. Losses are urgent. Break-even or a profit decline of at least 20% from positive profit triggers a watch. Operating expense growth of 25% triggers a watch and 50% is urgent. Category increases count at 25% growth if the increase is at least 5% of prior total operating spend.</p>
        <p>Empty or expired stock is urgent. Stock at or below minimum and batches expiring within 14 days trigger a watch. Refresh records after changes. These checks run when you open or refresh the dashboard.</p>
      </div>
    </details>
  </section>;
}
