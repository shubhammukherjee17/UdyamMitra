'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { useInvoiceBusiness } from '@/hooks/useInvoiceBusiness';
import { gstMonthInvoices, gstStates, gstUnits, prepareGstr1Review, type InvoiceGstReview } from '@/lib/reports/gstr1';
import { downloadJSON } from '@/utils/export';
import type { Party, Transaction } from '@/types';

const inputClass = 'min-w-0 rounded-lg border border-white/15 bg-[#111] px-3 py-2 text-sm text-white [color-scheme:dark]';
const reviewsPerPage = 10;

export function Gstr1Review({ initialMonth, transactions, parties }: {
  initialMonth: string; transactions: Transaction[]; parties: Party[];
}) {
  const { business, loadingBusiness } = useInvoiceBusiness();
  const [month, setMonth] = useState(initialMonth);
  const [minimumHsnDigits, setMinimumHsnDigits] = useState<4 | 6>();
  const [review, setReview] = useState<Record<string, InvoiceGstReview>>({});
  const [page, setPage] = useState(1);
  const supplierGstin = typeof business?.gstin === 'string' ? business.gstin.trim().toUpperCase() : '';

  const invoices = useMemo(() => gstMonthInvoices(transactions, month), [transactions, month]);
  const buyerGstins = useMemo(() => new Map(parties.map(party => [party.id, party.gstin])), [parties]);
  const { problems, exceptions, draft } = useMemo(() => prepareGstr1Review({
    supplierGstin, month, minimumHsnDigits, transactions, review,
  }), [supplierGstin, month, minimumHsnDigits, transactions, review]);
  const issuesByInvoice = new Map(exceptions.map(issue => [issue.invoiceId, issue.messages]));
  const lastPage = Math.max(1, Math.ceil(invoices.length / reviewsPerPage));
  const currentPage = Math.min(page, lastPage);

  function updateInvoice(invoiceId: string, updates: Partial<InvoiceGstReview>) {
    setReview(current => ({ ...current, [invoiceId]: { ...current[invoiceId], ...updates } }));
  }

  function updateLine(invoiceId: string, index: number, updates: { hsn?: string; unit?: string }) {
    setReview(current => {
      const invoice = current[invoiceId];
      return { ...current, [invoiceId]: {
        ...invoice, lines: { ...invoice?.lines, [index]: { ...invoice?.lines?.[index], ...updates } },
      } };
    });
  }

  return (
    <section aria-labelledby="gstr1-review" className="space-y-4 rounded-2xl border border-white/10 bg-[#0A0A0A] p-4 sm:p-5 print:hidden">
      <div>
        <h2 id="gstr1-review" className="text-xl font-heading font-semibold text-white">GSTR-1 draft review</h2>
        <p className="mt-1 text-sm text-zinc-400">Review posted sales for a full month. This review uses its own month and includes all parties and items.</p>
        <p className="mt-1 text-sm text-amber-200">For review only. Confirm regular domestic taxable sales here. Other supply types, adjustments, and portal filing require separate review.</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm text-zinc-200">
          Filing month
          <input type="month" min="2024-08" className={inputClass} value={month} onChange={event => {
            setMonth(event.target.value);
            setMinimumHsnDigits(undefined);
            setPage(1);
          }} />
        </label>
        <label className="grid gap-1 text-sm text-zinc-200">
          Previous financial year’s aggregate turnover
          <select className={inputClass} value={minimumHsnDigits ?? ''} onChange={event => {
            setMinimumHsnDigits(event.target.value === '4' ? 4 : event.target.value === '6' ? 6 : undefined);
          }}>
            <option value="">Select turnover band</option>
            <option value="4">Up to ₹5 crore</option>
            <option value="6">Above ₹5 crore</option>
          </select>
        </label>
        <button
          type="button" disabled={loadingBusiness || !draft}
          onClick={() => draft && downloadJSON(`gstr1_draft_${draft.month}`, draft)}
          className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-200 disabled:opacity-40"
        >
          <Download className="h-4 w-4" /> Download GSTR-1 draft JSON
        </button>
      </div>
      {loadingBusiness ? <p className="text-sm text-zinc-400">Loading supplier GSTIN…</p> : (
        <div className="space-y-1 text-sm">
          <p className="text-zinc-300">Supplier GSTIN <span className="font-mono text-white">{supplierGstin || 'Unavailable'}</span></p>
          {problems.map(problem => <p key={problem} className="text-amber-200">{problem}</p>)}
          {!!problems.length && <Link href="/settings" className="text-emerald-300 underline">Business Settings</Link>}
        </div>
      )}
      <p role="status" className="text-sm text-zinc-300">
        {invoices.length - exceptions.length} of {invoices.length} invoices included. {exceptions.length} awaiting review or excluded.
      </p>
      {invoices.length > 0 && <p className="text-sm text-zinc-400">Check the buyer and HSN/SAC against the original invoice. Review entries are held on this page until you leave GST Summary.</p>}
      {invoices.slice((currentPage - 1) * reviewsPerPage, currentPage * reviewsPerPage).map(row => {
        const entry = review[row.id];
        const savedGstin = buyerGstins.get(row.partyId) ?? '';
        const issues = issuesByInvoice.get(row.id);
        return (
          <details key={row.id} className="rounded-lg border border-white/10 p-3">
            <summary className="cursor-pointer text-sm font-semibold text-white">
              {row.number || row.id} · {row.partyName || 'Customer'} · <span className={issues ? 'text-amber-200' : 'text-emerald-300'}>{issues ? 'Needs review' : 'Reviewed'}</span>
            </summary>
            <div className="mt-3 grid gap-3">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <label className="grid content-start gap-1 text-sm text-zinc-200">
                  Place of supply for regular domestic sales
                  <select className={inputClass} value={entry?.placeOfSupply ?? ''} onChange={event => updateInvoice(row.id, { placeOfSupply: event.target.value })}>
                    <option value="">Select state or union territory</option>
                    <option value="outside-scope">Outside this draft’s scope</option>
                    {[...gstStates].map(([code, name]) => <option key={code} value={code}>{code} · {name}</option>)}
                  </select>
                </label>
                <label className="grid content-start gap-1 text-sm text-zinc-200">
                  Buyer’s GST registration
                  <select className={inputClass} value={entry?.buyer ?? ''} onChange={event => updateInvoice(row.id, {
                    buyer: event.target.value === 'registered' ? 'registered' : event.target.value === 'unregistered' ? 'unregistered' : undefined,
                    recipientGstin: entry?.recipientGstin ?? savedGstin,
                  })}>
                    <option value="">Confirm registration</option>
                    <option value="registered">Registered</option>
                    <option value="unregistered">Unregistered</option>
                  </select>
                </label>
                {entry?.buyer === 'registered' && <label className="grid content-start gap-1 text-sm text-zinc-200">
                  Buyer GSTIN
                  <input className={inputClass} maxLength={15} value={entry.recipientGstin ?? ''} onChange={event => updateInvoice(row.id, { recipientGstin: event.target.value })} />
                </label>}
              </div>
              {(row.items ?? []).map((line, index) => (
                <div className="flex flex-wrap items-end gap-3 border-t border-white/10 pt-3" key={index}>
                  <p className="w-full text-sm text-zinc-300">{index + 1}. {line.name} · Quantity {line.quantity} · {line.taxRate}% GST</p>
                  <label className="grid gap-1 text-sm text-zinc-200">
                    HSN/SAC
                    <input className={inputClass} inputMode="numeric" maxLength={8} value={entry?.lines?.[index]?.hsn ?? ''} onChange={event => updateLine(row.id, index, { hsn: event.target.value })} />
                  </label>
                  <label className="grid gap-1 text-sm text-zinc-200">
                    GST unit code
                    <select className={inputClass} value={entry?.lines?.[index]?.unit ?? ''} onChange={event => updateLine(row.id, index, { unit: event.target.value })}>
                      <option value="">Select unit</option>
                      {gstUnits.map(unit => <option key={unit} value={unit}>{unit}</option>)}
                    </select>
                  </label>
                </div>
              ))}
              {issues && <ul className="list-disc space-y-1 pl-5 text-sm text-amber-200">
                {issues.map(message => <li key={message}>{message}</li>)}
              </ul>}
            </div>
          </details>
        );
      })}
      {lastPage > 1 && <div className="flex flex-wrap items-center gap-3 text-sm text-zinc-200">
        <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="rounded border border-white/10 px-3 py-1 disabled:opacity-40">Previous invoices</button>
        <span>Page {currentPage} of {lastPage}</span>
        <button type="button" disabled={currentPage === lastPage} onClick={() => setPage(currentPage + 1)} className="rounded border border-white/10 px-3 py-1 disabled:opacity-40">Next invoices</button>
      </div>}
    </section>
  );
}
