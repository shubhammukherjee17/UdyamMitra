'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useTransactionStore } from '@/store/useTransactionStore';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useAuth, usePermission } from '@/hooks/useAuth';
import { getDocument } from '@/lib/firebase/firestore';
import { generateInvoicePDF } from '@/lib/pdf/generateInvoice';
import { ArrowLeft, Download, Printer, QrCode, Share2, Edit } from 'lucide-react';
import Link from 'next/link';
import { format } from 'date-fns';
import { QRCodeSVG } from 'qrcode.react';
import { Business } from '@/types';
import { useNotificationStore } from '@/store/useNotificationStore';
import { numberToWords } from '@/utils/numberToWords';
import { invoiceBalanceDue } from '@/lib/sales/payment';

export default function InvoiceViewPage() {
  const addNotification = useNotificationStore((state) => state.addNotification);
  const params = useParams();
  const router = useRouter();
  const { profile } = useAuth();
  const canEditSales = usePermission('sales', 'edit');
  const { transactions, isLoading } = useTransactionStore();
  const { parties } = useMasterDataStore();
  const [isGenerating, setIsGenerating] = useState(false);

  const invoiceId = params.id as string;
  const invoice = transactions.find(t => t.id === invoiceId && t.type === 'sale_invoice');
  const balanceDue = invoice ? invoiceBalanceDue(invoice) : null;
  
  const [business, setBusiness] = useState<Business | null>(null);

  useEffect(() => {
    if (!isLoading && !invoice) {
      router.push('/sales');
    }
    
    async function fetchBusiness() {
      if (profile?.currentBusinessId) {
        try {
          const b = await getDocument<Business>('businesses', profile.currentBusinessId);
          setBusiness(b);
        } catch (e) {
          console.error("Failed to load business profile", e);
        }
      }
    }
    fetchBusiness();
  }, [isLoading, invoice, router, profile]);

  if (isLoading || !invoice) {
    return <div className="p-8 text-center text-slate-500">Loading invoice...</div>;
  }

  const party = parties.find(p => p.id === invoice.partyId);

  const handleRecordPayment = () => {
    if (balanceDue === null || balanceDue <= 0 || invoice.status === 'cancelled' || invoice.status === 'paid') return;
    router.push(`/sales/${invoiceId}/payment/new`);
  };

  const handleDownload = async () => {
    try {
      setIsGenerating(true);
      await generateInvoicePDF(invoice, business || { name: profile?.name || 'My Business' }, 'save', party);
    } catch (error) {
      console.error('Failed to generate PDF', error);
      addNotification('Failed to generate PDF', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleShare = async () => {
    try {
      setIsGenerating(true);
      const blob = await generateInvoicePDF(invoice, business || { name: profile?.name || 'My Business' }, 'blob', party) as Blob;
      
      const safePartyName = (invoice.partyName || 'Party').replace(/\s+/g, '_');
      const file = new File([blob], `${invoice.number}_${safePartyName}.pdf`, { type: 'application/pdf' });
      
      if (navigator.share && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `Invoice ${invoice.number}`,
          text: `Here is the invoice ${invoice.number} from ${business?.name || profile?.name || 'our business'}.`,
          files: [file]
        });
      } else {
        addNotification('Sharing files is not supported on this device/browser. Please download the PDF and share manually.', 'warning');
      }
    } catch (error) {
      console.error('Failed to share PDF', error);
      addNotification('Failed to share PDF', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Header Actions */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <Link 
          href="/sales"
          className="flex items-center gap-2 text-slate-400 hover:text-white transition-colors text-sm font-bold"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Invoices
        </Link>
        
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <button 
            onClick={() => window.print()}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-[#121c17] hover:bg-[#1a231f] text-white border border-[#1a231f] px-4 py-2.5 rounded-lg transition-colors text-sm font-bold"
          >
            <Printer className="w-4 h-4" /> Print
          </button>
          {canEditSales && (invoice.status === 'draft' || invoice.status === 'unpaid') && (
            <Link 
              href={`/sales/new?editId=${invoice.id}`}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-[#121c17] hover:bg-[#1a231f] text-white border border-[#1a231f] px-4 py-2.5 rounded-lg transition-colors text-sm font-bold"
            >
              <Edit className="w-4 h-4" /> Edit
            </Link>
          )}
          <button 
            onClick={handleShare}
            disabled={isGenerating}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-[#121c17] hover:bg-[#1a231f] text-white border border-[#1a231f] px-4 py-2.5 rounded-lg transition-colors text-sm font-bold disabled:opacity-50"
          >
            <Share2 className="w-4 h-4" /> Share
          </button>
          <button 
            onClick={handleDownload}
            disabled={isGenerating}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 px-4 py-2.5 rounded-lg transition-all active:scale-[0.98] text-sm font-semibold shadow-sm disabled:opacity-50"
          >
            {isGenerating ? (
              <span className="w-4 h-4 border-2 border-zinc-950 border-t-transparent rounded-full animate-spin flex-shrink-0"></span>
            ) : (
              <Download className="w-4 h-4" />
            )}
            Download PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left: Invoice Preview Document */}
        <div className="lg:col-span-2 bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden print:shadow-none print:border-none">
          <div className="p-8 md:p-12 text-slate-900 bg-white relative">
            
            {/* Document Header */}
            <div className="flex justify-between items-start border-b border-slate-200 pb-8 mb-8">
              <div className="flex items-center gap-4">
                {business?.logoBase64 ? (
                  <img src={business.logoBase64} alt={business.name} className="w-16 h-16 object-contain" />
                ) : (
                  <svg className="w-16 h-16 flex-shrink-0" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
                    {/* Red Hexagon */}
                    <polygon points="50,5 90,28 90,72 50,95 10,72 10,28" fill="#DE3B3B" />
                    {/* White Cursor Arrow */}
                    <path d="M42,30 L65,53 L54,55 L65,70 L58,73 L47,58 L42,67 Z" fill="#FFFFFF" />
                  </svg>
                )}
                <div>
                  <h2 className="text-3xl font-black tracking-tight text-slate-900 uppercase leading-none">
                    {(() => {
                      const name = business?.name || profile?.name || 'MY BUSINESS';
                      const words = name.split(' ');
                      if (words.length > 1) {
                        return (
                          <>
                            <span className="text-slate-950 font-black">{words[0]}</span>
                            <span className="text-[#DE3B3B] font-black ml-1">{words.slice(1).join(' ')}</span>
                          </>
                        );
                      }
                      return <span className="text-slate-950 font-black">{name}</span>;
                    })()}
                  </h2>
                  <p className="text-[10px] font-bold text-slate-400 tracking-[0.25em] uppercase mt-1">
                    {business?.gstin ? `GSTIN: ${business.gstin}` : 'TAGLINE SPACE'}
                  </p>
                </div>
              </div>
              
              <div className="bg-[#F3F4F6] text-slate-950 font-black text-lg px-6 py-2.5 rounded-lg border border-slate-200 uppercase tracking-wider shadow-sm flex items-center justify-center min-w-[150px] text-center">
                {invoice.type === 'sale_invoice' ? 'Invoice/Bill' : invoice.type === 'purchase_invoice' ? 'Purchase Bill' : 'Invoice'}
              </div>
            </div>

            {/* Metadata Fields Row */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 border-b border-slate-100 pb-8 mb-8 text-xs">
              {/* Left Column */}
              <div className="space-y-2">
                <div className="flex gap-2">
                  <span className="text-slate-400 w-32 font-bold uppercase tracking-wider">Sales Order no.</span>
                  <span className="text-slate-700 font-bold">: SO-LBHO-{invoice.number}</span>
                </div>
                <div className="flex gap-2">
                  <span className="text-slate-400 w-32 font-bold uppercase tracking-wider">Invoice No.</span>
                  <span className="text-slate-700 font-bold">: {invoice.number}</span>
                </div>
                <div className="flex gap-2 items-start">
                  <span className="text-slate-400 w-32 font-bold uppercase tracking-wider">Buyer Name</span>
                  <span className="text-slate-800 font-extrabold">: {invoice.partyName}</span>
                </div>
                <div className="flex gap-2 items-start">
                  <span className="text-slate-400 w-32 font-bold uppercase tracking-wider">Buyer Address</span>
                  <span className="text-slate-600 font-medium max-w-[280px]">: {party?.billingAddress || invoice.customerAddress || 'N/A'}</span>
                </div>
              </div>
              
              {/* Right Column */}
              <div className="space-y-2 md:text-right">
                <div className="flex md:justify-end gap-2">
                  <span className="text-slate-400 w-32 md:w-auto font-bold uppercase tracking-wider">Invoice Date</span>
                  <span className="text-slate-700 font-bold">: {format(new Date(invoice.date), 'dd MMM yyyy')}</span>
                </div>
                <div className="flex md:justify-end gap-2">
                  <span className="text-slate-400 w-32 md:w-auto font-bold uppercase tracking-wider">Issue Date</span>
                  <span className="text-slate-700 font-bold">: {format(new Date(invoice.date), 'dd MMM yyyy')}</span>
                </div>
                <div className="flex md:justify-end gap-2">
                  <span className="text-slate-400 w-32 md:w-auto font-bold uppercase tracking-wider">Account No.</span>
                  <span className="text-slate-700 font-bold">: {business?.upiId || '123456789'}</span>
                </div>
              </div>
            </div>

            {/* Items Table */}
            <div className="mb-8 border border-slate-300 rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse min-w-[650px]">
                  <thead className="bg-[#000000] text-white">
                    <tr>
                      <th className="border border-slate-800 px-4 py-3.5 text-center font-black tracking-wider w-16">NO.</th>
                      <th className="border border-slate-800 px-4 py-3.5 font-black tracking-wider">PRODUCT DESCRIPTION</th>
                      <th className="border border-slate-800 px-4 py-3.5 text-center font-black tracking-wider w-28">QUANTITY</th>
                      <th className="border border-slate-800 px-4 py-3.5 text-right font-black tracking-wider w-36">UNIT PRICE</th>
                      <th className="border border-slate-800 px-4 py-3.5 text-right font-black tracking-wider w-36">DISCOUNT</th>
                      <th className="border border-slate-800 px-4 py-3.5 text-right font-black tracking-wider w-36">TOTAL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {invoice.items.map((item, idx) => {
                      return (
                        <tr key={idx} className="hover:bg-slate-50 transition-colors">
                          <td className="border border-slate-200 px-4 py-3 text-center text-slate-400 font-bold">
                            {String(idx + 1).padStart(2, '0')}
                          </td>
                          <td className="border border-slate-200 px-4 py-3 font-extrabold text-slate-800 uppercase">
                            {item.name}
                          </td>
                          <td className="border border-slate-200 px-4 py-3 text-center text-slate-700 font-bold uppercase">
                            {item.quantity} PCS
                          </td>
                          <td className="border border-slate-200 px-4 py-3 text-right text-slate-500 font-bold">
                            ₹{item.rate.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="border border-slate-200 px-4 py-3 text-right text-slate-500 font-bold">
                            {item.discount && item.discount > 0 ? (
                              `₹${item.discount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="border border-slate-200 px-4 py-3 text-right text-slate-500 font-bold">
                            ₹{item.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                        </tr>
                      );
                    })}
                    
                    {/* Bottom Summary Row inside table border */}
                    <tr className="bg-slate-50/50">
                      <td colSpan={3} className="border border-slate-200 px-4 py-3 text-[10px] font-black uppercase text-slate-700">
                        IN WORD : {numberToWords(invoice.grandTotal)}
                      </td>
                      <td colSpan={2} className="border border-slate-200 px-4 py-3 text-right text-[10px] font-black uppercase text-slate-700">
                        TOTAL AMOUNT
                      </td>
                      <td className="border border-slate-200 px-4 py-3 text-right text-xs font-black text-slate-800">
                        ₹{invoice.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Totals & Signature Details */}
            <div className="flex flex-col md:flex-row justify-between items-start gap-8 mb-10 text-xs">
              
              {/* Left Column: Totals & Signature */}
              <div className="w-full md:w-1/2 space-y-8">
                <div className="max-w-xs space-y-2 text-slate-500 font-bold">
                  <div className="flex justify-between">
                    <span>Sub-Total</span>
                    <span className="text-slate-800">₹{invoice.subTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                  {invoice.taxAmountTotal > 0 && (
                    <div className="flex justify-between">
                      <span>Tax: GST</span>
                      <span className="text-slate-800">₹{invoice.taxAmountTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                  )}
                  {invoice.discountTotal > 0 && (
                    <div className="flex justify-between text-red-500">
                      <span>Discount</span>
                      <span>-₹{invoice.discountTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-900 bg-slate-100 px-3 py-2.5 rounded border border-slate-200 font-black">
                    <span>Grand Total</span>
                    <span>₹{invoice.grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                </div>

                {/* Signature Line */}
                <div className="pt-4">
                  <div className="w-48 text-center">
                    <div className="h-14 flex items-end justify-center mb-1 pb-1">
                      {business?.signatureBase64 ? (
                        <img src={business.signatureBase64} alt="Signature" className="max-h-12 object-contain" />
                      ) : (
                        <span className="font-serif italic text-xl text-slate-800 font-semibold tracking-wider opacity-60">
                          {business?.name ? business.name.split(' ')[0] : profile?.name ? profile.name.split(' ')[0] : 'Manager'}
                        </span>
                      )}
                    </div>
                    <div className="border-t border-slate-400"></div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-1.5">Manager Signature</p>
                  </div>
                </div>
              </div>

              {/* Right Column: Total Due & Terms */}
              <div className="w-full md:w-1/2 flex flex-col items-start md:items-end text-left md:text-right">
                <div className="mb-4">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Due:</p>
                  <h1 className="text-3xl font-black text-slate-950 mt-1 tracking-tight">
                    {balanceDue === null ? '—' : '₹' + balanceDue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </h1>
                </div>
                
                <div className="max-w-sm mt-6 text-left border-l-2 border-slate-200 pl-4 md:border-l-0 md:pl-0">
                  <p className="text-[10px] font-black text-slate-850 uppercase tracking-wider">
                    Developed By: {business?.name || 'UdyamMitra'} {business?.phone ? ` - ${business.phone}` : ''}
                  </p>
                  <p className="text-[9px] text-slate-400 mt-1.5 leading-relaxed font-medium">
                    Thank you for your business. Please ensure payment is processed via the UPI code or account details listed above. All checks should be made payable to the business name above.
                  </p>
                </div>
              </div>
            </div>

            {/* Address Footer */}
            <div className="text-center py-4 border-t border-slate-100 flex items-center justify-center gap-1.5 text-[9px] font-bold text-slate-400 uppercase tracking-wider">
              <svg className="w-3.5 h-3.5 text-[#DE3B3B]" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" />
              </svg>
              <span>{business?.address || 'Your Street Address Here, Brand Bridge-12345'}</span>
            </div>

            {/* Wave Graphic */}
            <div className="relative h-12 w-full overflow-hidden bg-white select-none -mx-8 md:-mx-12 w-[calc(100%+4rem)] md:w-[calc(100%+6rem)]">
              <svg viewBox="0 0 800 64" preserveAspectRatio="none" className="absolute bottom-0 left-0 w-full h-full">
                <path d="M 450 64 Q 650 -16 800 24 L 800 64 Z" fill="black" />
              </svg>
            </div>

            {/* Bottom Black Contact Bar */}
            <div className="bg-black text-white py-4 px-6 md:px-12 flex flex-col sm:flex-row justify-between items-center gap-3 text-[9px] font-bold uppercase tracking-wider -mx-8 md:-mx-12 w-[calc(100%+4rem)] md:w-[calc(100%+6rem)] relative z-10 select-none">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#DE3B3B] flex items-center justify-center">
                  <svg className="w-2.5 h-2.5 text-white" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M6.62 10.79a15.15 15.15 0 0 0 6.57 6.57l2.2-2.2c.27-.27.67-.36 1.01-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z" />
                  </svg>
                </span>
                <span>{business?.phone || '000 0000 00000'}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#DE3B3B] flex items-center justify-center">
                  <svg className="w-2.5 h-2.5 text-white" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z" />
                  </svg>
                </span>
                <span className="lowercase">{business?.email || 'yourname@email.com'}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[#DE3B3B] flex items-center justify-center">
                  <svg className="w-2.5 h-2.5 text-white" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z" />
                  </svg>
                </span>
                <span>{business?.upiId || 'yourwebsitename.com'}</span>
              </div>
            </div>

          </div>
        </div>

        {/* Right: Actions & Details Panel (Hidden on Print) */}
        <div className="lg:col-span-1 space-y-4 print:hidden">
          
          <div className="bg-[#141414] border border-zinc-800 rounded-xl p-6 shadow-sm">
            <h3 className="text-sm font-semibold text-white mb-4">Invoice Status</h3>
            <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold uppercase tracking-wider
              ${invoice.status === 'paid' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 
                invoice.status === 'partially_paid' ? 'bg-yellow-500/10 text-yellow-400 border border-yellow-500/20' : 
                'bg-red-500/10 text-red-400 border border-red-500/20'}
            `}>
              <div className={`w-2 h-2 rounded-full 
                ${invoice.status === 'paid' ? 'bg-emerald-400' : 
                  invoice.status === 'partially_paid' ? 'bg-yellow-400' : 
                  'bg-red-400'}
              `}></div>
              {invoice.status.replace('_', ' ')}
            </div>

            <div className="mt-6 space-y-3 pt-6 border-t border-zinc-800">
              <div className="flex justify-between">
                <span className="text-sm text-zinc-400">Total Amount</span>
                <span className="text-sm font-semibold text-white">₹{invoice.grandTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-zinc-400">Amount Paid</span>
                <span className="text-sm font-semibold text-emerald-400">₹{(invoice.amountPaid ?? (invoice.status === 'paid' ? invoice.grandTotal : 0)).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-zinc-400">Balance Due</span>
                <span className="text-sm font-semibold text-red-400">{balanceDue === null ? '—' : '₹' + balanceDue.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
              </div>
            </div>

            {canEditSales && (
              <button 
                onClick={handleRecordPayment}
                disabled={balanceDue === null || balanceDue <= 0 || invoice.status === 'cancelled' || invoice.status === 'paid'}
                className="w-full mt-6 bg-emerald-500 text-zinc-950 hover:bg-emerald-400 py-2.5 rounded-lg text-sm font-semibold transition-all active:scale-[0.98] shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {invoice.status === 'cancelled' ? 'Cancelled' : balanceDue === null ? 'Balance unavailable' : balanceDue <= 0 || invoice.status === 'paid' ? 'Fully Paid' : 'Record Payment'}
              </button>
            )}
          </div>
          
          {/* UPI Payment Gateway / QR Code */}
          {balanceDue !== null && balanceDue > 0 && invoice.status !== 'cancelled' && invoice.status !== 'paid' && (
            <div className="bg-[#141414] border border-zinc-800 rounded-xl p-6 shadow-sm flex flex-col items-center text-center">
              <h3 className="text-sm font-semibold text-white mb-1 w-full text-left flex items-center gap-2">
                <QrCode className="w-4 h-4 text-emerald-400" /> Scan to Pay
              </h3>
              <p className="text-xs text-zinc-400 font-medium mb-6 w-full text-left">
                {business?.upiId ? 'Pay instantly via any UPI App' : 'Demo UPI Gateway - Set in Settings'}
              </p>
              
              <div className="bg-white p-3 rounded-xl shadow-md border border-zinc-200 inline-block">
                <QRCodeSVG 
                  value={`upi://pay?pa=${business?.upiId || 'udyammitra@upi'}&pn=${encodeURIComponent(business?.name || 'My Business')}&am=${Number(balanceDue.toFixed(2))}&cu=INR&tn=${encodeURIComponent(`Invoice ${invoice.number}`)}`} 
                  size={160} 
                  level="H"
                  includeMargin={false}
                />
              </div>
              
              <p className="text-xs font-semibold text-zinc-300 mt-4 tracking-wider uppercase">₹{balanceDue.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
              <p className="text-[10px] text-zinc-500 font-mono mt-1">UPI ID: {business?.upiId || 'udyammitra@upi'}</p>
              <div className="flex flex-wrap gap-2 items-center justify-center mt-3">
                <span className="px-2 py-1 bg-white/5 border border-zinc-800 rounded text-[10px] font-medium text-zinc-400">GPay</span>
                <span className="px-2 py-1 bg-white/5 border border-zinc-800 rounded text-[10px] font-medium text-zinc-400">PhonePe</span>
                <span className="px-2 py-1 bg-white/5 border border-zinc-800 rounded text-[10px] font-medium text-zinc-400">Paytm</span>
                <span className="px-2 py-1 bg-white/5 border border-zinc-800 rounded text-[10px] font-medium text-zinc-400">Amazon Pay</span>
              </div>
            </div>
          )}

        </div>

      </div>
    </div>
  );
}
