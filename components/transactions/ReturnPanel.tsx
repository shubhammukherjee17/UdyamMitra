'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { invoiceAmount } from '@/lib/sales/invoicePresentation';
import { isPostedTransaction } from '@/lib/parties/ledger';
import { calculateReturn, isReturnNote, returnCalendarDay } from '@/lib/transactions/returns';
import { useTransactionStore } from '@/store/useTransactionStore';
import { recordedInvoiceAmounts } from '@/lib/sales/payment';
import type { Transaction } from '@/types';

export function ReturnPanel({ source, canEdit }: { source: Transaction; canEdit: boolean }) {
  const prefix = useId();
  const { transactions, postReturn } = useTransactionStore();
  const notes = transactions.filter(row => row.returnOfId === source.id && isReturnNote(row));
  const sales = source.type === 'sale_invoice';
  const label = sales ? 'Credit Note' : 'Debit Note';
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(returnCalendarDay);
  const [reason, setReason] = useState('');
  const [quantities, setQuantities] = useState<Record<number, string>>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const sending = useRef(false);
  const request = useRef<{ payload: string; id: string } | null>(null);
  const remaining = source.items.map((line, index) => (Math.round(line.quantity * 1_000_000) - (source.returnedUnits?.[index] ?? 0)) / 1_000_000);
  const available = isPostedTransaction(source) && remaining.some(quantity => quantity > 0);
  const lines = Object.entries(quantities).filter(([, value]) => value && Number(value) !== 0)
    .map(([index, value]) => ({ index: Number(index), quantity: Number(value) }));
  let preview: ReturnType<typeof calculateReturn> | null;
  try {
    preview = lines.length ? calculateReturn(source, lines) : null;
  } catch {
    preview = null;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    if (!preview) {
      setError('Enter at least one return quantity within the remaining amount.');
      return;
    }
    sending.current = true;
    setPending(true);
    setError('');
    setFeedback('');
    const input = { side: sales ? 'sales' as const : 'purchases' as const, sourceId: source.id, date, reason, lines,
      revision: (sales ? source.saleRevision : source.purchaseRevision) ?? 0 };
    const payload = JSON.stringify(input);
    if (request.current?.payload !== payload) request.current = { payload, id: crypto.randomUUID() };
    try {
      const note = await postReturn({ ...input, requestId: request.current.id });
      if (!note) return;
      request.current = null;
      setQuantities({});
      setReason('');
      setOpen(false);
      setFeedback(`${label} ${note.number} posted.`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not post the return.');
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  if (!(canEdit && available) && !notes.length) return null;
  let excessPaid = 0;
  if (notes.length) {
    try {
      const { total, paid, credited } = recordedInvoiceAmounts(source);
      excessPaid = Math.max(0, paid - (total - credited)) / 100;
    } catch {
      // Some older documents cannot provide a reliable payment balance.
    }
  }
  const fieldClass = 'rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-white [color-scheme:dark]';
  return (
    <section className="space-y-4 rounded-xl border border-zinc-800 bg-[#141414] p-5 text-sm text-zinc-300" aria-labelledby={`${prefix}-heading`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={`${prefix}-heading`} className="text-base font-semibold text-white">{sales ? 'Sales Returns' : 'Purchase Returns'}</h2>
        {canEdit && available && !open && <button type="button" onClick={() => setOpen(true)} className="rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-zinc-950">Record Return</button>}
      </div>
      {feedback && <p role="status">{feedback}</p>}
      {excessPaid > 0 && <p>{sales ? 'Customer credit from this invoice' : 'Amount recoverable from supplier'} · ₹{invoiceAmount(excessPaid)}</p>}
      {notes.map(note => (
        <details key={note.id} className="rounded-lg border border-zinc-800 p-3">
          <summary className="cursor-pointer text-white">{label} {note.number} · {note.date.slice(0, 10)} · ₹{invoiceAmount(note.grandTotal)}</summary>
          <div className="mt-3 space-y-2">
            <p>Original document {source.number} · {note.partyName}</p>
            {note.returnReason && <p>{note.returnReason}</p>}
            <ul className="space-y-1">{note.items.map((line, index) => (
              <li key={index}>{line.name} × {line.quantity} · GST {line.taxRate}% (₹{invoiceAmount(line.taxAmount)}) · ₹{invoiceAmount(line.totalAmount)}</li>
            ))}</ul>
          </div>
        </details>
      ))}
      {canEdit && available && open && (
        <form onSubmit={submit} className="space-y-4">
          <p>The note adjusts the account balance and GST. Any refund is handled separately.</p>
          <fieldset disabled={pending} className="space-y-3">
            <label className="flex flex-wrap items-center gap-2">Return date
              <input type="date" required value={date} min={source.date.slice(0, 10)} max={returnCalendarDay()} onChange={event => setDate(event.target.value)} className={fieldClass} />
            </label>
            {source.items.map((line, index) => remaining[index] > 0 && (
              <label key={index} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-800 p-3">
                <span>Return quantity for {line.name} · Line {index + 1} · {remaining[index]} remaining</span>
                <input type="number" min="0" max={remaining[index]} step="0.000001" value={quantities[index] ?? ''}
                  onChange={event => setQuantities({ ...quantities, [index]: event.target.value })} className={`w-32 ${fieldClass}`} />
              </label>
            ))}
            <label className="flex flex-col gap-2">Reason (optional)
              <input value={reason} maxLength={500} onChange={event => setReason(event.target.value)} className={fieldClass} />
            </label>
          </fieldset>
          {preview && <p className="font-semibold text-white">Return total ₹{invoiceAmount(preview.grandTotal)} · GST ₹{invoiceAmount(preview.taxAmountTotal)}</p>}
          {error && <p role="alert" className="text-red-300">{error}</p>}
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={pending} onClick={() => setOpen(false)} className="rounded-lg border border-zinc-700 px-4 py-2">Cancel</button>
            <button type="submit" disabled={!preview || pending} className="rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-zinc-950 disabled:opacity-50">
              {pending ? 'Posting…' : `Post ${label}`}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
