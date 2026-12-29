'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { CalendarClock, ChevronRight, RefreshCw } from 'lucide-react';
import { ChatAssistant } from '@/components/ai/ChatAssistant';
import { useAuth } from '@/hooks/useAuth';
import { auth } from '@/lib/firebase/config';
import { filters, outcomes, reason, type Bill, type Page, type RequestData, type Review } from '@/lib/collections/model';
import { workspaceRevision } from '@/lib/workspace/revision';

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 px-3 text-sm hover:bg-white/10 disabled:opacity-50';
const primary = button + ' bg-emerald-400 font-semibold text-black hover:bg-emerald-300';
const field = 'mt-2 block min-h-12 w-full min-w-0 rounded-xl border border-white/15 bg-zinc-900 px-3 text-base text-white';
const panel = 'rounded-2xl border border-white/10 bg-[#191c19] p-4 sm:p-5';
type Filter = keyof typeof filters;
const target = (businessId: string, bill: Bill) => ({ businessId, invoiceId: bill.id, version: bill.follow?.version ?? 0, paise: bill.paise });

async function request<T>(data: RequestData, signal?: AbortSignal): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Sign in to open collections.');
  const response = await fetch('/api/collections', { method: 'POST', signal,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Could not load collections.');
  return result;
}

export default function Collections() {
  const { businessId, checkPermission, user } = useAuth();
  const edit = checkPermission('sales', 'edit');
  return businessId && user && checkPermission('sales') &&
    <Queue key={[businessId, user.uid, edit].join(':')} businessId={businessId} edit={edit} />;
}

function Queue({ businessId, edit }: { businessId: string; edit: boolean }) {
  const { checkPermission } = useAuth();
  const [filter, setFilter] = useState<Filter>('all');
  const [cursors, setCursors] = useState<NonNullable<Page['after']>[]>([]);
  const [page, setPage] = useState<Page>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [selected, setSelected] = useState<Bill>();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    async function load() {
      for (let pass = 0; pass < 20; pass++) {
        const result = await request<Page | { indexing: true }>({ action: 'list', businessId, filter, after: cursors.at(-1) }, signal);
        if (signal.aborted) return;
        if (!('indexing' in result)) { setPage(result); setPreparing(false); return; }
        setPreparing(true);
      }
      throw new Error('More invoices need indexing. Refresh to continue from the last saved batch.');
    }
    void load().catch(err => { if (!signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [businessId, cursors, filter]);

  function reset(next: Filter = filter, stack: typeof cursors = [], message = '') {
    setPage(undefined); setError(''); setPreparing(false); setNotice(message);
    setFilter(next); setCursors(stack);
    heading.current?.focus();
  }
  const after = page?.after;
  return <div className="mx-auto max-w-5xl space-y-5 pb-24 text-zinc-200 [overflow-wrap:anywhere]">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <Link className="text-sm text-emerald-300" href="/sales">‹ Sales</Link>
        <h1 ref={heading} tabIndex={-1} className="mt-2 text-3xl font-semibold text-white outline-none">Collections</h1>
      </div>
      <div className="flex items-center gap-2">
        {checkPermission('aiTools') && <ChatAssistant inline />}
        <button className={button} onClick={() => reset()}><RefreshCw size={16} />Refresh</button>
      </div>
    </header>
    <p className="max-w-2xl text-sm leading-6 text-zinc-400">Earliest contact date first. Promises and larger balances take priority on the same day. A scheduled follow-up replaces the invoice due date for sorting.</p>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Collection filters">
      {(Object.keys(filters) as Filter[]).map(key => <button key={key} aria-pressed={filter === key} onClick={() => reset(key)}
        className={button + ' aria-pressed:border-emerald-400/60 aria-pressed:bg-emerald-400/10 aria-pressed:text-emerald-200'}>{filters[key]}</button>)}
    </div>
    {notice && <p role="status" className="text-sm text-emerald-300">{notice}</p>}
    {error ? <p role="alert" className={panel + ' text-amber-200'}>{error}</p>
      : !page ? <p role="status">{preparing ? 'Preparing open invoices in batches…' : 'Checking balances…'}</p> : <>
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm text-zinc-400">
          <span>{page.today} · India time</span><span>Page {cursors.length + 1} · {page.rows.length} {page.rows.length === 1 ? 'invoice' : 'invoices'}</span>
        </div>
        {!page.rows.length && <p className={panel}>No open invoices in this view.</p>}
        <div className="space-y-3">
          {page.rows.map(bill => {
            const invoice = '/sales/' + encodeURIComponent(bill.id);
            const active = (bill.follow?.next || bill.dueDay || 'undated') <= page.today;
            return <article key={bill.id} aria-label={'Invoice ' + bill.number} className={panel}>
              <div className="flex flex-wrap justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-white">{bill.customer}</h2>
                  <Link href={invoice} prefetch={false} className="mt-1 inline-block text-sm text-emerald-300 underline underline-offset-4">Invoice {bill.number}</Link>
                </div>
                <div>
                  <p className="text-xl font-semibold tabular-nums text-white">{money.format(bill.paise / 100)}</p>
                  <p className="text-xs text-zinc-400">{bill.dueDay ? 'Due ' + bill.dueDay : 'No invoice due date'}</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
                <div>
                  <p className={'flex items-center gap-2 text-sm ' + (active ? 'text-amber-200' : 'text-zinc-300')}>
                    <CalendarClock size={16} />{reason(bill, page.today)}
                  </p>
                  {bill.follow && <p className="mt-1 text-xs text-zinc-400">{outcomes[bill.follow.outcome]} · {stamp(bill.follow.at)}</p>}
                </div>
                {edit && <div className="flex flex-wrap gap-2">
                  <Link className={button} prefetch={false} href={invoice + '/payment/new'}>Record payment</Link>
                  <button className={primary} onClick={() => setSelected(bill)}>Follow up <ChevronRight size={16} /></button>
                </div>}
              </div>
            </article>;
          })}
        </div>
        <div className="flex justify-between gap-3">
          <button disabled={!cursors.length} className={button} onClick={() => reset(filter, cursors.slice(0, -1))}>Previous</button>
          <button disabled={!after} className={button} onClick={() => after && reset(filter, [...cursors, after])}>Next</button>
        </div>
      </>}
    {selected && <FollowUp bill={selected} businessId={businessId} close={saved => {
      setSelected(undefined);
      if (saved) reset(filter, [], 'Follow-up saved. No message was sent.');
    }} />}
  </div>;
}

const stamp = (at: number) => new Date(at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

function FollowUp({ businessId, bill, close }: { businessId: string; bill: Bill; close: (saved: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [review, setReview] = useState<Review>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const controller = new AbortController();
    void request<Review>({ action: 'review', ...target(businessId, bill) }, controller.signal)
      .then(result => { if (!controller.signal.aborted) setReview(result); })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => { controller.abort(); el.close(); };
  }, [businessId, bill]);

  async function submit(form?: FormData) {
    if (!review || busy) return;
    const current = workspaceRevision.capture();
    setError(''); setMessage(''); setBusy(true);
    try {
      const data = target(businessId, bill);
      if (form) {
        await request({ action: 'log', ...data, outcome: form.get('outcome') as keyof typeof outcomes, next: String(form.get('next')) });
        if (current()) close(true);
      } else {
        const check = await request<Review>({ action: 'review', ...data });
        if (!current()) return;
        if (check.message !== review.message || check.bill.customer !== review.bill.customer) {
          setReview(check);
          throw new Error('The draft changed. Review it before copying.');
        }
        if (!navigator.clipboard) throw new Error('Select the draft text to copy it on this device.');
        await navigator.clipboard.writeText(check.message);
        setMessage('Copied. Check the recipient before sending.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete the request.');
    } finally { setBusy(false); }
  }

  return <dialog ref={dialog} aria-labelledby="contact-title" onCancel={e => { e.preventDefault(); if (!busy) close(false); }}
    className="m-auto max-h-[90dvh] w-[min(94vw,34rem)] overflow-y-auto rounded-2xl border border-white/15 bg-zinc-950 p-4 text-zinc-100 backdrop:bg-black/80 sm:p-6">
    <div className="flex items-center justify-between gap-3">
      <h2 id="contact-title" className="text-base sm:text-xl font-semibold">Payment follow-up</h2>
      <button disabled={busy} className={button + ' shrink-0'} onClick={() => close(false)}>Close</button>
    </div>
    {!review && !error && <p role="status">Verifying the current balance…</p>}
    {review && <>
      <p className="mt-3 font-semibold">{review.bill.customer} · {review.bill.number}</p>
      <p className="mt-1 text-sm text-amber-200">{reason(review.bill, review.today)}</p>
      <div className="my-4 rounded-xl bg-white/5 p-4 text-sm">
        <p className="font-medium text-emerald-300">Suggested message</p>
        <p className="my-3 select-text leading-6">{review.message}</p>
        <button disabled={busy} className={button} onClick={() => void submit()}>Copy message</button>
        <p className="mt-2 text-xs text-zinc-400">You choose where to send it. Copying does not log contact.</p>
        {message && <p role="status" className="mt-2 text-emerald-300">{message}</p>}
      </div>
      <form onSubmit={event => { event.preventDefault(); void submit(new FormData(event.currentTarget)); }} className="space-y-4 text-sm">
        <label className="block">Outcome
          <select className={field} name="outcome" defaultValue="snoozed">
            {Object.entries(outcomes).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
          </select>
        </label>
        <label className="block">Next contact or promise date (India time)
          <input name="next" required type="date" min={review.today} className={field} />
        </label>
        <button className={primary} disabled={busy}>Save follow-up</button>
      </form>
    </>}
    {error && <p role="alert" className="mt-3 text-sm text-amber-200">{error}</p>}
    {review && review.history.length > 0 && <section className="mt-5 border-t border-white/10 pt-4 text-sm">
      <h3 className="font-medium">Recent activity · last 10</h3>
      {review.history.map(item => <p key={item.version} className="mt-2 text-zinc-400">
        {stamp(item.at)} · {outcomes[item.outcome]} · {item.next}
      </p>)}
    </section>}
  </dialog>;
}
