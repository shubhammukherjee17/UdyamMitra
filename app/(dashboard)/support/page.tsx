'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Headset, Send } from 'lucide-react';
import { HelpTopics } from '@/components/support/HelpTopics';
import { useAuth } from '@/hooks/useAuth';
import {
  maxTicketMessageLength, recentSupportTickets, submitSupportTicket, ticketCategories, ticketInput,
  type SupportTicket,
} from '@/lib/support/tickets';
import { workspaceRevision } from '@/lib/workspace/revision';

const inputClass = 'w-full rounded-xl border border-white/15 bg-[#111] px-4 py-3 text-white [color-scheme:dark]';
const cardClass = 'space-y-4 rounded-2xl border border-white/10 bg-[#0A0A0A] p-5 sm:p-6';

export default function SupportPage() {
  const { user, businessId } = useAuth();
  const userId = user?.uid;
  const [category, setCategory] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState('');
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const listKey = JSON.stringify([businessId, userId, reload]);
  const [history, setHistory] = useState<{ key: string; tickets?: SupportTicket[] }>();
  const pending = useRef<{ key: string; id: string } | null>(null);
  const busy = useRef(false);
  const result = history?.key === listKey ? history : undefined;

  useEffect(() => {
    if (!businessId || !userId) return;
    let current = true;
    void recentSupportTickets(businessId, userId).then(
      tickets => { if (current) setHistory({ key: listKey, tickets }); },
      () => { if (current) setHistory({ key: listKey }); },
    );
    return () => { current = false; };
  }, [businessId, userId, listKey]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userId || !businessId || busy.current) return;
    setError('');
    setReceipt('');
    try {
      const input = ticketInput(category, message);
      const key = JSON.stringify([businessId, userId, input]);
      if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
      const isCurrent = workspaceRevision.capture();
      busy.current = true;
      setSubmitting(true);
      try {
        const id = await submitSupportTicket(businessId, userId, pending.current.id, input);
        if (isCurrent()) {
          pending.current = null;
          setReceipt(id);
          setCategory('');
          setMessage('');
          setReload(value => value + 1);
        }
      } catch {
        if (isCurrent()) setError('The ticket could not be saved. Your description is still here. Try again.');
      } finally {
        busy.current = false;
        if (isCurrent()) setSubmitting(false);
      }
    } catch (validationError) {
      setError(validationError instanceof Error ? validationError.message : 'Check the ticket details.');
    }
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 pb-12 pt-4">
      <header>
        <h1 className="flex items-center gap-3 font-heading text-3xl font-semibold text-white"><Headset className="h-8 w-8 text-brand-primary" /> Support</h1>
        <p className="mt-2 text-sm text-zinc-400">Submit an issue and find your tickets for this workspace.</p>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className={cardClass} aria-labelledby="open-ticket">
            <h2 id="open-ticket" className="font-heading text-lg font-semibold text-white">Open a support ticket</h2>
            {receipt && <p role="status" className="break-all rounded-xl bg-emerald-500/10 p-3 text-sm text-emerald-200">Ticket saved. Reference <span className="font-mono">{receipt}</span></p>}
            {error && <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
            <form onSubmit={handleSubmit} className="space-y-4">
              <label htmlFor="ticket-category" className="block text-sm text-zinc-300">Category</label>
              <select id="ticket-category" value={category} onChange={event => setCategory(event.target.value)} className={inputClass} required disabled={submitting}>
                <option value="">Select a category</option>
                {Object.entries(ticketCategories).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
              <label htmlFor="ticket-message" className="block text-sm text-zinc-300">Description</label>
              <textarea id="ticket-message" value={message} onChange={event => setMessage(event.target.value)} className={inputClass} rows={5}
                maxLength={maxTicketMessageLength} placeholder="Describe what happened and what you expected." required disabled={submitting} />
              <button type="submit" disabled={!businessId || !userId || submitting || !category || !message.trim()}
                className="flex items-center gap-2 rounded-xl bg-brand-primary px-5 py-3 text-sm font-semibold text-black disabled:opacity-50">
                <Send className="h-4 w-4" />{submitting ? 'Saving ticket…' : 'Submit ticket'}
              </button>
            </form>
          </section>
          <section className={cardClass} aria-labelledby="recent-tickets">
            <div className="flex items-center justify-between gap-3">
              <h2 id="recent-tickets" className="font-heading text-lg font-semibold text-white">Your recent tickets</h2>
              <button type="button" onClick={() => setReload(value => value + 1)} disabled={!result} className="text-sm text-emerald-300 underline disabled:opacity-50">Refresh tickets</button>
            </div>
            {!result ? <p role="status" className="text-sm text-zinc-400">Loading tickets…</p> :
              !result.tickets ? <p role="alert" className="text-sm text-red-200">Tickets could not be loaded. Refresh to try again.</p> :
                result.tickets.length === 0 ? <p className="text-sm text-zinc-400">You haven’t submitted any tickets in this workspace.</p> :
                  <ul className="space-y-2">{result.tickets.map(ticket => <li key={ticket.id}>
                    <details className="rounded-xl border border-white/10 p-3 text-sm text-zinc-200">
                      <summary className="cursor-pointer font-semibold">{ticketCategories[ticket.category]} · {ticket.status === 'resolved' ? 'Resolved' : 'Open'}</summary>
                      <p className="mt-2 break-all text-xs text-zinc-400">Reference <span className="font-mono">{ticket.id}</span> · {ticket.createdAt.toDate().toLocaleString('en-IN')}</p>
                      <p className="mt-2 whitespace-pre-wrap break-words">{ticket.message}</p>
                    </details>
                  </li>)}</ul>}
          </section>
        </div>
        <aside className={cardClass}>
          <h2 className="font-heading text-lg font-semibold text-white">Common questions</h2>
          <HelpTopics />
          <Link href="/help-center" className="inline-block text-sm text-emerald-300 underline">Open the Help Center</Link>
        </aside>
      </div>
    </div>
  );
}
