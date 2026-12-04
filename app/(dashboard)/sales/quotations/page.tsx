'use client';

import Link from 'next/link';
import { usePermission } from '@/hooks/useAuth';
import { invoiceAmount } from '@/lib/sales/invoicePresentation';
import { useTransactionStore } from '@/store/useTransactionStore';

export default function SalesQuotationsPage() {
  const canEdit = usePermission('sales', 'edit');
  const { transactions, transactionsReady, isLoading } = useTransactionStore();
  const quotations = transactions.filter(row => row.type === 'estimate');

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <Link href="/sales" className="text-sm font-semibold text-slate-400 hover:text-white">Back to Invoices</Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold text-white">Sales Quotations</h1>
        {canEdit && <Link href="/sales/new?mode=quotation" className="rounded-xl bg-emerald-500 px-4 py-2.5 font-semibold text-zinc-950">Create Quotation</Link>}
      </div>
      {isLoading ? <p className="text-zinc-400">Loading quotations…</p> :
        !transactionsReady ? <p role="alert" className="text-zinc-400">Could not load quotations. Reload to try again.</p> :
        !quotations.length ? <p className="rounded-xl border border-white/10 p-6 text-zinc-400">No quotations yet.</p> :
        <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#141414]">
          <table className="w-full text-left text-sm text-zinc-200">
            <thead className="text-zinc-400">
              <tr>{['Quotation', 'Customer', 'Status', 'Total'].map(label => <th key={label} scope="col" className="p-4">{label}</th>)}</tr>
            </thead>
            <tbody>
              {quotations.map(quote => (
                <tr key={quote.id} className="border-t border-white/10">
                  <td className="p-4"><Link className="font-semibold text-emerald-400 hover:underline" href={`/sales/quotations/${quote.id}`}>{quote.number}</Link></td>
                  <td className="p-4">{quote.partyName}</td>
                  <td className="p-4 capitalize">{quote.quotationStatus ?? 'Legacy estimate'}</td>
                  <td className="p-4">₹{invoiceAmount(quote.grandTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>}
    </div>
  );
}
