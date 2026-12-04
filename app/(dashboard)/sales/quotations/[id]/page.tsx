'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { format } from 'date-fns';
import { usePermission } from '@/hooks/useAuth';
import { invoiceAmount } from '@/lib/sales/invoicePresentation';
import { useTransactionStore } from '@/store/useTransactionStore';
import type { Transaction } from '@/types';

export default function QuotationPage() {
  const { id } = useParams<{ id: string }>();
  const { transactions, transactionsReady, isLoading } = useTransactionStore();
  const quotation = transactions.find(row => row.id === id && row.type === 'estimate');
  if (!quotation) {
    const message = isLoading ? 'Loading quotation…' : transactionsReady ? 'Quotation not found.' : 'Could not load the quotation. Reload to try again.';
    return <p className="p-8 text-zinc-400">{message}</p>;
  }
  return <QuotationDetails key={quotation.id} quotation={quotation} />;
}

function QuotationDetails({ quotation }: { quotation: Transaction }) {
  const canEdit = usePermission('sales', 'edit');
  const save = useTransactionStore(state => state.saveQuotation);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const conversion = useRef<{ requestId: string; date: string } | null>(null);

  async function update(action: 'accept' | 'convert') {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError('');
    try {
      const quotationId = quotation.id;
      if (action === 'accept') await save({ action, quotationId });
      else {
        conversion.current ??= { requestId: crypto.randomUUID(), date: format(new Date(), 'yyyy-MM-dd') };
        await save({ action, quotationId, ...conversion.current });
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save the quotation.');
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  const { quotationStatus, convertedInvoiceId } = quotation;
  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      <Link href="/sales/quotations" className="text-sm font-semibold text-slate-400 hover:text-white">Back to Quotations</Link>
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-semibold text-white">Quotation {quotation.number}</h1>
        <p role="status" className="rounded-lg bg-white/5 px-3 py-1 text-sm capitalize text-zinc-300">{quotationStatus ?? 'Legacy estimate'}</p>
      </div>
      <p className="text-sm text-zinc-300">{quotation.partyName} · {quotation.date.slice(0, 10)}</p>
      {error && <p role="alert" className="rounded-lg bg-red-500/10 p-4 text-red-300">{error}</p>}
      <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#141414]">
        <table className="w-full text-left text-sm text-zinc-200">
          <thead className="text-zinc-400">
            <tr>{['Item', 'Quantity', 'Rate', 'Discount', 'GST', 'Total'].map(label => <th key={label} scope="col" className="p-3">{label}</th>)}</tr>
          </thead>
          <tbody>
            {quotation.items.map((line, index) => (
              <tr key={index} className="border-t border-white/10">
                <td className="p-3">{line.name}</td><td className="p-3">{line.quantity}</td><td className="p-3">₹{invoiceAmount(line.rate)}</td>
                <td className="p-3">₹{invoiceAmount(line.discount)}</td><td className="p-3">{line.taxRate}%</td><td className="p-3">₹{invoiceAmount(line.totalAmount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t border-white/10 p-4 text-right font-semibold text-white">Grand total ₹{invoiceAmount(quotation.grandTotal)}</p>
      </div>
      {quotationStatus === 'converted' && convertedInvoiceId && (
        <Link className="font-semibold text-emerald-400 hover:underline" href={`/sales/${convertedInvoiceId}`}>View Invoice</Link>
      )}
      {canEdit && (quotationStatus === 'draft' || quotationStatus === 'accepted') && (
        <button type="button" disabled={pending} className="rounded-xl bg-emerald-500 px-4 py-2.5 font-semibold text-zinc-950 disabled:opacity-50"
          onClick={() => void update(quotationStatus === 'draft' ? 'accept' : 'convert')}>
          {pending ? 'Saving…' : quotationStatus === 'draft' ? 'Mark Accepted' : 'Convert to Invoice'}
        </button>
      )}
    </div>
  );
}
