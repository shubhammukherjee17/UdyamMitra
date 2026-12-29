'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Download, Edit, Printer, Share2 } from 'lucide-react';
import { useTransactionStore } from '@/store/useTransactionStore';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { usePermission } from '@/hooks/useAuth';
import { useInvoiceBusiness } from '@/hooks/useInvoiceBusiness';
import { invoiceAmount, invoiceFilename, invoicePresentation } from '@/lib/sales/invoicePresentation';
import { downloadInvoiceFile, shareInvoiceFile } from '@/lib/sales/shareInvoice';
import { InvoiceTemplate } from '@/components/sales/InvoiceTemplate';
import { ReturnPanel } from '@/components/transactions/ReturnPanel';
import { hasReturns } from '@/lib/parties/ledger';

const rupees = (amount: number | null) => amount === null ? 'Unavailable' : `₹${invoiceAmount(amount)}`;

export default function InvoiceViewPage() {
  const { id } = useParams<{ id: string }>();
  const canEdit = usePermission('sales', 'edit');
  const canViewParties = usePermission('parties');
  const { transactions, isLoading } = useTransactionStore();
  const { parties, items: inventoryItems } = useMasterDataStore();
  const { business, loadingBusiness } = useInvoiceBusiness();
  const invoice = transactions.find(row => row.id === id && row.type === 'sale_invoice');
  const party = parties.find(row => row.id === invoice?.partyId);
  const buyer = useMemo(
    () => (party ? { billingAddress: party.billingAddress, phone: party.phone, email: party.email } : undefined),
    [party],
  );
  const itemUnits = useMemo(
    () => Object.fromEntries(inventoryItems.filter(item => item.unit).map(item => [item.id, item.unit])),
    [inventoryItems],
  );
  const [prepared, setPrepared] = useState<{ invoice: typeof invoice; business: typeof business; buyer?: typeof buyer; file?: File }>();
  const [feedback, setFeedback] = useState('');
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!invoice || !business) return;
    let current = true;
    async function prepare() {
      if (!invoice || !business) return;
      const source = { invoice, business, buyer };
      try {
        const { generateInvoicePDF } = await import('@/lib/pdf/generateInvoice');
        const pdf = await generateInvoicePDF(invoice, business, 'blob', buyer, itemUnits);
        if (!pdf) throw new Error('PDF is unavailable.');
        const file = new File([pdf], invoiceFilename(invoice), { type: 'application/pdf' });
        if (current) setPrepared({ ...source, file });
      } catch {
        if (current) setPrepared(source);
      }
    }
    void prepare();
    return () => { current = false; };
  }, [invoice, business, buyer, itemUnits]);

  if (!invoice) {
    return <p className="p-8 text-center text-slate-400">{isLoading ? 'Loading invoice…' : 'Invoice not found.'}</p>;
  }
  if (!business) {
    return <p className="p-8 text-center text-slate-400">{loadingBusiness ? 'Loading invoice branding…' : 'Could not load the workspace branding. Reload to try again.'}</p>;
  }

  const view = invoicePresentation(invoice, business, buyer);
  const currentPdf = prepared?.invoice === invoice && prepared.business === business && prepared.buyer === buyer
    ? prepared : undefined;
  const file = currentPdf?.file;

  const share = async () => {
    if (!file || sharing) return;
    setFeedback('');
    setSharing(true);
    try {
      if (await shareInvoiceFile(file, `Invoice ${invoice.number}`) === 'downloaded') {
        setFeedback('The PDF was downloaded. You can attach it to a message.');
      }
    } catch {
      setFeedback('Could not share or download the invoice PDF.');
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link href="/sales" className="flex items-center gap-2 text-sm font-bold text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" /> Back to Invoices
        </Link>
        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          {canEdit && <Link href="/sales/new" className="rounded-lg border border-emerald-700 px-4 py-2 text-emerald-300 print:hidden">Next invoice</Link>}
          {canViewParties && invoice.status !== 'draft' && invoice.status !== 'cancelled' && <Link
            href={`/sales/${encodeURIComponent(invoice.id)}/gst`} className="rounded-lg bg-[#121c17] px-4 py-2 text-white">GST documents</Link>}
          {canEdit && !hasReturns(invoice) && (invoice.status === 'draft' || invoice.status === 'unpaid') && (
            <Link href={`/sales/new?editId=${invoice.id}`} className="flex gap-2 rounded-lg bg-[#121c17] px-4 py-2 text-white">
              <Edit className="h-4 w-4" /> Edit
            </Link>
          )}
          <button onClick={() => window.print()} className="flex gap-2 rounded-lg bg-[#121c17] px-4 py-2 text-white">
            <Printer className="h-4 w-4" /> Print
          </button>
          <button onClick={share} disabled={!file || sharing} className="flex gap-2 rounded-lg bg-[#121c17] px-4 py-2 text-white disabled:opacity-50">
            <Share2 className="h-4 w-4" /> Share
          </button>
          <button onClick={() => file && downloadInvoiceFile(file)} disabled={!file} className="flex gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-zinc-950 disabled:opacity-50">
            <Download className="h-4 w-4" /> Download PDF
          </button>
        </div>
      </div>
      {feedback && <p role="status" className="text-sm text-zinc-300">{feedback}</p>}
      {invoice.sourceQuotationId && (
        <Link className="inline-block text-sm font-semibold text-emerald-400 hover:underline" href={`/sales/quotations/${invoice.sourceQuotationId}`}>
          View source quotation
        </Link>
      )}
      {currentPdf && !file && <p role="alert" className="text-sm text-red-300">Could not prepare the invoice PDF. You can still print the invoice.</p>}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <InvoiceTemplate invoice={invoice} business={business} buyer={buyer} itemUnits={itemUnits} />

        <aside className="space-y-4 rounded-xl border border-zinc-800 bg-[#141414] p-6 text-sm text-white">
          <h2 className="font-semibold">Invoice status</h2>
          <p className="capitalize text-zinc-300">{view.status}</p>
          <p>Balance due <strong className="ml-2">{rupees(view.due)}</strong></p>
          {view.canPay && !view.payUrl && <p className="text-zinc-400">Set a valid UPI ID in business settings to enable the payment QR.</p>}
          {canEdit && view.canPay && (
            <Link href={`/sales/${id}/payment/new`} className="inline-flex rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-zinc-950">
              Record Payment
            </Link>
          )}
        </aside>
      </div>
      <ReturnPanel key={invoice.id} source={invoice} canEdit={canEdit} />
    </div>
  );
}
