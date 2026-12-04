'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Download, Edit, Printer, Share2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useTransactionStore } from '@/store/useTransactionStore';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { usePermission } from '@/hooks/useAuth';
import { useInvoiceBusiness } from '@/hooks/useInvoiceBusiness';
import { invoiceAmount, invoiceFilename, invoicePresentation } from '@/lib/sales/invoicePresentation';
import { downloadInvoiceFile, shareInvoiceFile } from '@/lib/sales/shareInvoice';
import { numberToWords } from '@/utils/numberToWords';
import { ReturnPanel } from '@/components/transactions/ReturnPanel';
import { hasReturns } from '@/lib/parties/ledger';

const rupees = (amount: number | null) => amount === null ? 'Unavailable' : `₹${invoiceAmount(amount)}`;

export default function InvoiceViewPage() {
  const { id } = useParams<{ id: string }>();
  const canEdit = usePermission('sales', 'edit');
  const { transactions, isLoading } = useTransactionStore();
  const { parties } = useMasterDataStore();
  const { business, loadingBusiness } = useInvoiceBusiness();
  const invoice = transactions.find(row => row.id === id && row.type === 'sale_invoice');
  const billingAddress = parties.find(row => row.id === invoice?.partyId)?.billingAddress;
  const [prepared, setPrepared] = useState<{ invoice: typeof invoice; business: typeof business; address?: string; file?: File }>();
  const [feedback, setFeedback] = useState('');
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!invoice || !business) return;
    let current = true;
    async function prepare() {
      if (!invoice || !business) return;
      const source = { invoice, business, address: billingAddress };
      try {
        const { generateInvoicePDF } = await import('@/lib/pdf/generateInvoice');
        const pdf = await generateInvoicePDF(invoice, business, 'blob', { billingAddress });
        if (!pdf) throw new Error('PDF is unavailable.');
        const file = new File([pdf], invoiceFilename(invoice), { type: 'application/pdf' });
        if (current) setPrepared({ ...source, file });
      } catch {
        if (current) setPrepared(source);
      }
    }
    void prepare();
    return () => { current = false; };
  }, [invoice, business, billingAddress]);

  if (!invoice) {
    return <p className="p-8 text-center text-slate-400">{isLoading ? 'Loading invoice…' : 'Invoice not found.'}</p>;
  }
  if (!business) {
    return <p className="p-8 text-center text-slate-400">{loadingBusiness ? 'Loading invoice branding…' : 'Could not load the workspace branding. Reload to try again.'}</p>;
  }

  const view = invoicePresentation(invoice, business, { billingAddress });
  const currentPdf = prepared?.invoice === invoice && prepared.business === business && prepared.address === billingAddress
    ? prepared : undefined;
  const file = currentPdf?.file;
  const totals = [
    ['Subtotal', rupees(invoice.subTotal)],
    ['Discount', invoice.discountTotal > 0 ? `-${rupees(invoice.discountTotal)}` : rupees(0)],
    ['GST', rupees(invoice.taxAmountTotal)],
    ['Grand total', rupees(invoice.grandTotal)],
    ['Amount paid', rupees(view.paid)],
    ...(hasReturns(invoice) ? [['Return credit', rupees(invoice.returnedTotal ?? 0)]] : []),
    ['Balance due', rupees(view.due)],
  ];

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
        <article className="invoice-print-document overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-xl lg:col-span-2" aria-label={`Invoice ${invoice.number}`}>
          <div className="space-y-6 p-6 md:p-10">
            <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
              <div className="flex min-w-0 items-start gap-4">
                {business.logoBase64 && <img src={business.logoBase64} alt={`${view.name} logo`} className="h-14 w-16 shrink-0 object-contain" />}
                <div className="min-w-0 break-words">
                  <h1 className="text-2xl font-bold">{view.name}</h1>
                  {business.gstin && <p className="mt-1 text-xs text-slate-600">GSTIN: {business.gstin}</p>}
                  {business.address && <p className="mt-1 text-xs text-slate-600">{business.address}</p>}
                </div>
              </div>
              <span className="rounded-md bg-emerald-50 px-4 py-2 text-sm font-bold uppercase tracking-wide text-emerald-800">Invoice</span>
            </header>

            <div className="grid grid-cols-2 gap-5 break-words text-xs">
              <div className="space-y-1">
                <p className="font-semibold text-slate-500">Billed to</p>
                <p className="text-sm font-bold">{invoice.partyName}</p>
                {view.buyerAddress && <p className="text-slate-600">{view.buyerAddress}</p>}
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-slate-600">
                <dt>Invoice no.</dt><dd className="font-semibold text-slate-900">{invoice.number}</dd>
                <dt>Invoice date</dt><dd>{view.date}</dd>
                {view.dueDate && <><dt>Due date</dt><dd>{view.dueDate}</dd></>}
                <dt>Status</dt><dd className="capitalize">{view.status}</dd>
              </dl>
            </div>

            <div className="invoice-print-table overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[480px] border-collapse text-xs">
                <thead className="bg-[#12251e] text-white">
                  <tr>
                    <th className="p-2 text-right">No.</th><th className="p-2 text-left">Description</th>
                    <th className="p-2 text-right">Qty</th><th className="p-2 text-right">Unit Price</th>
                    <th className="p-2 text-right">Discount</th><th className="p-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {invoice.items.map((item, index) => (
                    <tr key={index}>
                      <td className="p-2 text-right text-slate-500">{index + 1}</td>
                      <td className="p-2 break-words font-semibold">{item.name}</td>
                      <td className="p-2 text-right">{item.quantity}</td>
                      <td className="p-2 text-right">{rupees(item.rate)}</td>
                      <td className="p-2 text-right">{item.discount > 0 ? rupees(item.discount) : '–'}</td>
                      <td className="p-2 text-right">{rupees(item.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="invoice-print-summary grid gap-6 text-xs sm:grid-cols-2">
              <div className="space-y-5">
                <p className="text-slate-600">In words: {numberToWords(invoice.grandTotal)}</p>
                {business.signatureBase64 && <div>
                  <img src={business.signatureBase64} alt="Authorized signature" className="h-10 max-w-44 object-contain object-left" />
                  <p className="mt-1 text-slate-600">Authorized signature</p>
                </div>}
              </div>
              <div className="space-y-4">
                <dl className="grid grid-cols-2 gap-x-2 gap-y-2">
                  {totals.map(([label, value]) => (
                    <div key={label} className="contents">
                      <dt className={label === 'Grand total' || label === 'Balance due' ? 'font-bold' : 'text-slate-600'}>{label}</dt>
                      <dd className="text-right font-semibold">{value}</dd>
                    </div>
                  ))}
                </dl>
                {view.payUrl ? (
                  <div className="flex items-center gap-3 border-t border-slate-200 pt-3">
                    <QRCodeSVG value={view.payUrl} size={112} marginSize={4} title="UPI payment QR code" />
                    <div className="min-w-0 break-all">
                      <p className="font-bold text-emerald-800">Scan to pay</p>
                      <p className="mt-1 text-slate-600">{view.upiId}</p>
                    </div>
                  </div>
                ) : view.canPay && <p className="text-slate-600">UPI payment is unavailable.</p>}
              </div>
            </div>
          </div>
          {(business.phone || business.email) && (
            <footer className="flex flex-wrap gap-x-5 gap-y-1 bg-[#12251e] px-6 py-3 text-xs text-white md:px-10">
              {business.phone && <span>{business.phone}</span>}
              {business.email && <span>{business.email}</span>}
            </footer>
          )}
        </article>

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
