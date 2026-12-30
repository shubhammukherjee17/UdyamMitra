'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { auth } from '@/lib/firebase/config';
import { finished, plans, type Plan, type Subscription } from '@/lib/billing/plans';

const primary = 'block min-h-11 w-full rounded-xl bg-emerald-400 px-4 py-3 text-center font-semibold text-zinc-950 disabled:opacity-50';
const secondary = 'block min-h-11 w-full rounded-xl border border-white/15 px-4 py-3 text-center disabled:opacity-50';

export default function Checkout({ plan, configured }: { plan: Plan; configured: boolean }) {
  const { user, business, loading, isOwner } = useAuth();
  const next = encodeURIComponent('subscribe:' + plan);
  return <div className="mt-6 space-y-4 border-t border-white/10 pt-5">
    {!configured && <p role="status" className="text-sm text-amber-200">Hosted checkout is unavailable until Razorpay test keys are connected.</p>}
    {loading ? <p>Checking account…</p> : !user ? <>
      <Link className={primary} href={'/login?next=' + next}>Sign in to continue</Link>
      <Link className={secondary} href={'/signup?next=' + next}>Create an account</Link>
    </> : !business ? <Link className={primary} href={'/signup?next=' + next}>Complete your business profile</Link>
      : !isOwner ? <p>Only the business owner can manage subscriptions.</p>
      : <>
        <p className="break-words">Billing for <strong>{business.name}</strong></p>
        {configured && <Manage key={business.id} businessId={business.id} plan={plan} />}
        <Link className="block text-sm text-emerald-300" href="/dashboard">Go to dashboard</Link>
      </>}
  </div>;
}

function Manage({ businessId, plan }: { businessId: string; plan: Plan }) {
  const [sub, setSub] = useState<Subscription | null>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [consent, setConsent] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const send = useCallback(async (data: object, signal?: AbortSignal) => {
    setBusy(true);
    setError('');
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error();
      const response = await fetch('/api/billing', {
        method: 'POST', signal, body: JSON.stringify({ businessId, ...data }),
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      });
      const result = await response.json();
      if (signal?.aborted) return;
      if (!response.ok) { setError(result.error || 'Refresh status to retry.'); return; }
      setSub(result.subscription);
      setConfirm(false);
      setConsent(false);
    } catch {
      if (!signal?.aborted) setError('Unable to verify checkout. Refresh status before retrying.');
    } finally { if (!signal?.aborted) setBusy(false); }
  }, [businessId]);

  useEffect(() => {
    const controller = new AbortController();
    void send({ action: 'refresh' }, controller.signal);
    return () => controller.abort();
  }, [send]);

  const current = sub && plans[sub.plan];
  const open = sub && !finished.includes(sub.status);
  return <>
    {error && <p role="alert" className="text-amber-200">{error}</p>}
    {sub && current && <div className="rounded-xl bg-white/5 p-4 text-sm">
      <p className="font-semibold">{current.name} · {current.period} · {sub.status}</p>
      <p>{sub.paid} of {current.cycles} test charges recorded</p>
      {open && sub.next && <p>Next scheduled charge {new Date(sub.next * 1000).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}</p>}
      {open && sub.plan !== plan && <p className="mt-2">Another plan is already open. Cancel it before switching.</p>}
    </div>}
    {!error && sub !== undefined && !open && <>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" disabled={busy} className="mt-1 size-5 shrink-0" checked={consent} onChange={e => setConsent(e.target.checked)} />
        I agree to simulate recurring {plans[plan].period} payments for this business.
      </label>
      <button className={primary} disabled={!consent || busy} onClick={() => send({ action: 'create', plan, consent })}>Prepare Razorpay test checkout</button>
    </>}
    {open && !error && sub.plan === plan && sub.status === 'created' && <>
      {sub.url ? <a href={sub.url} className={primary} target="_blank" rel="noopener noreferrer">Open Razorpay test checkout ↗</a>
        : <p>Razorpay has not provided a checkout link. Refresh status to retry.</p>}
      <p className="text-sm text-zinc-400">After authorising in the new tab, return here and refresh status. Use test details only.</p>
    </>}
    <button className={secondary} disabled={busy} onClick={() => send({ action: 'refresh' })}>{busy ? 'Checking Razorpay…' : 'Refresh status'}</button>
    {open && !error && (confirm ? <>
      <p>Stop this test subscription immediately?</p>
      <button disabled={busy} className={secondary} onClick={() => send({ action: 'cancel', id: sub.id })}>Confirm cancellation</button>
      <button disabled={busy} className={secondary} onClick={() => setConfirm(false)}>Keep subscription</button>
    </> : <button className={secondary} disabled={busy} onClick={() => setConfirm(true)}>Cancel test subscription</button>)}
  </>;
}
