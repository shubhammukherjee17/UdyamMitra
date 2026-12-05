'use client';

import { Mail, MapPin, Phone } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { Transaction } from '@/types';
import { hasReturns } from '@/lib/parties/ledger';
import {
  invoiceAmount,
  invoicePresentation,
  type InvoiceBusiness,
  type InvoiceBuyer,
} from '@/lib/sales/invoicePresentation';
import { numberToWords } from '@/utils/numberToWords';

const rupees = (amount: number | null) => (amount === null ? 'Unavailable' : `₹${invoiceAmount(amount)}`);

interface InvoiceTemplateProps {
  invoice: Transaction;
  business: InvoiceBusiness;
  buyer?: InvoiceBuyer | null;
  itemUnits?: Record<string, string>;
}

export function InvoiceTemplate({ invoice, business, buyer, itemUnits }: InvoiceTemplateProps) {
  const view = invoicePresentation(invoice, business, buyer);
  const title = invoice.type === 'purchase_invoice' ? 'PURCHASE BILL' : 'INVOICE';
  const summaryRows: Array<[string, string, boolean]> = [
    ['Subtotal', rupees(invoice.subTotal), false],
    ...(invoice.discountTotal > 0 ? [['Discount', `-${rupees(invoice.discountTotal)}`, false] as [string, string, boolean]] : []),
    ['GST (Tax)', rupees(invoice.taxAmountTotal), false],
    ['Grand total', rupees(invoice.grandTotal), true],
    ['Amount paid', rupees(view.paid), false],
    ...(hasReturns(invoice) ? [['Return credit', rupees(invoice.returnedTotal ?? 0), false] as [string, string, boolean]] : []),
    ['Balance due', rupees(view.due), true],
  ];

  return (
    <article
      className="invoice-print-document overflow-hidden border-[10px] border-[#262626] bg-[#F3F3F3] text-[#262626] shadow-xl sm:border-[14px] lg:col-span-2"
      aria-label={`Invoice ${invoice.number}`}
    >
      <div className="space-y-7 p-6 sm:p-9">
        {/* Top Two-Column Section */}
        <div className="grid grid-cols-1 items-start gap-7 md:grid-cols-[34%_1fr]">
          {/* Left Dark Card + Overlapping QR */}
          <div className="relative">
            <div className="relative z-10 mx-auto -mb-14 flex h-[122px] w-[122px] items-center justify-center bg-white p-2.5 shadow-sm">
              <QRCodeSVG
                value={view.qrValue}
                size={102}
                marginSize={1}
                bgColor="#FFFFFF"
                fgColor="#262626"
                title={view.payUrl ? 'UPI payment QR code' : 'Invoice QR code'}
              />
            </div>

            <div className="bg-[#262626] px-6 pb-7 pt-18 text-xs text-[#E5E5E5] shadow-sm">
              <div className="space-y-3">
                <div>
                  <p className="font-bold text-white">Date :</p>
                  <p className="mt-0.5">{view.date}</p>
                </div>

                {view.dueDate && (
                  <div>
                    <p className="font-bold text-white">Due Date :</p>
                    <p className="mt-0.5">{view.dueDate}</p>
                  </div>
                )}
              </div>

              <div className="my-4 h-px w-6 bg-white/70" />

              <div className="space-y-1.5 break-words">
                <p className="font-bold text-white">To</p>
                <p className="font-medium text-white">{invoice.partyName}</p>
                {view.buyerPhone && <p className="text-[#D4D4D4]">{view.buyerPhone}</p>}
                {view.buyerEmail && <p className="text-[#D4D4D4]">{view.buyerEmail}</p>}
                {view.buyerAddress && <p className="text-[#D4D4D4]">{view.buyerAddress}</p>}
              </div>
            </div>
          </div>

          {/* Right Brand Header + Title + Info Card */}
          <div className="space-y-5 pt-1">
            <header className="flex items-center gap-3">
              {business.logoBase64 ? (
                <img
                  src={business.logoBase64}
                  alt={`${view.name} logo`}
                  className="h-11 w-11 shrink-0 object-contain"
                />
              ) : (
                <svg
                  viewBox="0 0 40 40"
                  className="h-10 w-10 shrink-0 text-[#262626]"
                  aria-hidden="true"
                >
                  <circle cx="20" cy="20" r="16" fill="none" stroke="currentColor" strokeWidth="4.5" />
                  <circle cx="20" cy="20" r="8" fill="currentColor" />
                </svg>
              )}
              <div className="min-w-0 break-words">
                <h1 className="text-base font-bold leading-tight text-[#262626]">{view.name}</h1>
                {view.tagline && <p className="mt-0.5 text-xs text-[#6B6B6B]">{view.tagline}</p>}
              </div>
            </header>

            <div>
              <h2 className="text-4xl font-black tracking-tight text-[#262626] sm:text-[42px] sm:leading-none">
                {title}
              </h2>
              <p className="mt-1.5 text-xs text-[#6B6B6B]">Document Payment Information</p>
            </div>

            <div className="grid grid-cols-2 bg-white px-5 py-4 text-xs shadow-sm">
              <div className="min-w-0 pr-3 break-words">
                <p className="text-[#6B6B6B]">{business.gstin ? 'GSTIN:' : 'Status:'}</p>
                <p className="mt-0.5 font-semibold text-[#262626] capitalize">
                  {business.gstin || view.status}
                </p>
              </div>
              <div className="min-w-0 border-l border-[#E5E5E5] pl-4 break-words">
                <p className="text-[#6B6B6B]">Invoice No:</p>
                <p className="mt-0.5 font-semibold text-[#262626]">{invoice.number}</p>
              </div>
            </div>

            <div className="grid grid-cols-[auto_1fr] items-start gap-6 text-xs">
              <div>
                <p className="font-bold leading-snug text-[#262626]">
                  Payment
                  <br />
                  Method
                </p>
                <div className="mt-1.5 h-[2px] w-5 bg-[#262626]" />
              </div>
              <div className="min-w-0 space-y-0.5 break-words text-[#6B6B6B]">
                {view.payUrl ? (
                  <>
                    <p className="font-semibold text-[#262626]">Scan to pay</p>
                    <p>{view.upiId}</p>
                    <p className="capitalize">Status: {view.status}</p>
                  </>
                ) : view.canPay ? (
                  <>
                    <p>UPI payment is unavailable.</p>
                    <p className="capitalize">Status: {view.status}</p>
                  </>
                ) : (
                  <>
                    <p className="font-semibold capitalize text-[#262626]">Status: {view.status}</p>
                    <p>Paid: {rupees(view.paid)}</p>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Middle White Card: Items Table & Totals */}
        <div className="invoice-print-table overflow-x-auto bg-white shadow-sm">
          <table className="w-full min-w-[480px] border-collapse text-xs">
            <thead>
              <tr className="bg-[#262626] text-white">
                <th className="px-5 py-3.5 text-left font-bold">Item Description</th>
                <th className="w-24 px-3 py-3.5 text-right font-bold">Rate</th>
                <th className="w-24 px-3 py-3.5 text-center font-bold">Unit</th>
                <th className="w-32 px-5 py-3.5 text-right font-bold">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((item, index) => {
                const unit = item.unit || itemUnits?.[item.itemId];
                const qtyLabel = unit ? `${item.quantity} ${unit}` : String(item.quantity);
                const meta = [
                  item.discount > 0 ? `Disc: ${rupees(item.discount)}` : '',
                  item.taxRate > 0 ? `GST ${item.taxRate}%` : '',
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <tr key={index} className="text-[#4B4B4B]">
                    <td className="px-5 py-2.5 align-top font-medium text-[#262626]">
                      <div className="break-words">{item.name}</div>
                      {meta && <div className="mt-0.5 text-[10px] text-[#888888]">{meta}</div>}
                    </td>
                    <td className="px-3 py-2.5 text-right align-top whitespace-nowrap">
                      {rupees(item.rate)}
                    </td>
                    <td className="px-3 py-2.5 text-center align-top whitespace-nowrap">
                      {qtyLabel}
                    </td>
                    <td className="border-l border-[#E5E5E5] px-5 py-2.5 text-right align-top font-medium text-[#262626] whitespace-nowrap">
                      {rupees(item.totalAmount)}
                    </td>
                  </tr>
                );
              })}

              {/* Spacer row before divider */}
              <tr>
                <td colSpan={3} className="pt-3" />
                <td className="border-l border-[#E5E5E5] pt-3" />
              </tr>

              {/* Totals block inside the same white card */}
              {summaryRows.map(([label, value, bold], idx) => (
                <tr
                  key={label}
                  className={idx === 0 ? 'border-t border-[#E5E5E5]' : undefined}
                >
                  <td colSpan={3} className={idx === 0 ? 'px-5 pb-1.5 pt-4' : 'px-5 py-1.5'}>
                    <div className="flex items-center justify-between gap-4 pr-6 sm:pr-12">
                      <span className={bold ? 'font-bold text-[#262626]' : 'font-semibold text-[#3A3A3A]'}>
                        {label}
                      </span>
                      <span className="font-bold text-[#262626]">:</span>
                    </div>
                  </td>
                  <td
                    className={`border-l border-[#E5E5E5] px-5 text-right whitespace-nowrap ${
                      idx === 0 ? 'pb-1.5 pt-4' : 'py-1.5'
                    } ${bold ? 'font-bold text-[#262626]' : 'text-[#4B4B4B]'}`}
                  >
                    {value}
                  </td>
                </tr>
              ))}
              <tr>
                <td colSpan={3} className="pb-4" />
                <td className="border-l border-[#E5E5E5] pb-4" />
              </tr>
            </tbody>
          </table>
        </div>

        {/* Bottom Footer Section */}
        <footer className="invoice-print-summary grid grid-cols-1 items-start gap-6 pt-1 text-xs sm:grid-cols-2">
          <div className="space-y-4">
            <p className="leading-relaxed text-[#6B6B6B]">
              In words: {numberToWords(invoice.grandTotal)}
            </p>
            {business.signatureBase64 && (
              <div>
                <img
                  src={business.signatureBase64}
                  alt="Authorized signature"
                  className="h-10 max-w-44 object-contain object-left"
                />
                <p className="mt-1 text-[#6B6B6B]">Authorized signature</p>
              </div>
            )}
          </div>

          <div className="space-y-3 sm:pl-4">
            {business.email && (
              <div className="flex items-start gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#262626] text-white">
                  <Mail className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 break-all">
                  <p className="font-bold text-[#262626]">E-mail</p>
                  <p className="text-[#6B6B6B]">{business.email}</p>
                </div>
              </div>
            )}

            {business.phone && (
              <div className="flex items-start gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#262626] text-white">
                  <Phone className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 break-words">
                  <p className="font-bold text-[#262626]">Phone</p>
                  <p className="text-[#6B6B6B]">{business.phone}</p>
                </div>
              </div>
            )}

            {(business.address || business.gstin) && (
              <div className="flex items-start gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#262626] text-white">
                  <MapPin className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 break-words text-[#6B6B6B]">
                  {business.address && <p className="font-medium text-[#262626]">{business.address}</p>}
                  {business.gstin && <p>GSTIN: {business.gstin}</p>}
                </div>
              </div>
            )}
          </div>
        </footer>
      </div>
    </article>
  );
}
