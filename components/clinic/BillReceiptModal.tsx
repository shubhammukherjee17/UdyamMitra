'use client';

import { useState, useRef } from 'react';
import {
  X,
  Printer,
  Share2,
  Download,
  IndianRupee,
  CheckCircle2,
  Stethoscope,
  Building2,
  Calendar,
  FileText,
  QrCode
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { ClinicBill } from '@/types/clinic';
import { useClinicStore } from '@/store/useClinicStore';
import { clinicBalanceDue, clinicNetPaid } from '@/lib/clinic/settlement';

interface BillReceiptModalProps {
  bill: ClinicBill | null;
  isOpen: boolean;
  onClose: () => void;
}

export function BillReceiptModal({ bill, isOpen, onClose }: BillReceiptModalProps) {
  const { settings } = useClinicStore();
  const [printFormat, setPrintFormat] = useState<'A4' | 'Thermal'>('A4');
  const printRef = useRef<HTMLDivElement>(null);

  if (!isOpen || !bill) return null;

  const handlePrint = () => {
    window.print();
  };

  const balanceDue = clinicBalanceDue(bill);
  const upiPayUrl = settings.upiId && balanceDue > 0
    ? `upi://pay?pa=${encodeURIComponent(settings.upiId)}&pn=${encodeURIComponent(settings.clinicName)}&am=${balanceDue}&cu=INR&tn=${encodeURIComponent(`Bill ${bill.billNumber}`)}`
    : '';

  const handleShareWhatsApp = () => {
    const text = `*Invoice from ${settings.clinicName}*%0A` +
      `Bill No: ${bill.billNumber}%0A` +
      `Patient: ${bill.patientName}%0A` +
      `Doctor: ${bill.doctorName}%0A` +
      `Date: ${new Date(bill.date).toLocaleDateString()}%0A` +
      `Total: ₹${bill.grandTotal.toFixed(2)}%0A` +
      `Net paid: ₹${clinicNetPaid(bill).toFixed(2)}%0A` +
      `Balance Due: ₹${balanceDue.toFixed(2)}%0A` +
      `Thank you for visiting Aarogya Mitra Clinic.`;
    window.open(`https://wa.me/?text=${text}`, '_blank');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-3xl bg-[#141613] border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Controls Header (Hidden on Print) */}
        <div className="print:hidden flex items-center justify-between px-6 py-4 border-b border-white/[0.08] bg-[#1a1c18]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#54D68C]/15 border border-[#54D68C]/30 flex items-center justify-center text-[#54D68C]">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-heading font-bold text-base text-white">Bill & Receipt #{bill.billNumber}</h2>
              <p className="text-xs text-[#9A9C97]">Patient: {bill.patientName} • Status: {bill.paymentStatus.toUpperCase()}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Format toggle */}
            <div className="flex bg-black/40 rounded-lg p-1 border border-white/10 text-xs">
              <button
                onClick={() => setPrintFormat('A4')}
                className={`px-3 py-1 rounded-md transition-colors ${printFormat === 'A4' ? 'bg-[#54D68C] text-[#062E1B] font-bold' : 'text-[#9A9C97]'}`}
              >
                Standard A4
              </button>
              <button
                onClick={() => setPrintFormat('Thermal')}
                className={`px-3 py-1 rounded-md transition-colors ${printFormat === 'Thermal' ? 'bg-[#54D68C] text-[#062E1B] font-bold' : 'text-[#9A9C97]'}`}
              >
                80mm Thermal
              </button>
            </div>

            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>

            <button
              onClick={handleShareWhatsApp}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#25D366]/20 hover:bg-[#25D366]/30 text-[#25D366] text-xs font-semibold transition-colors border border-[#25D366]/30"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </button>

            <button
              onClick={onClose}
              className="p-1.5 text-[#9A9C97] hover:text-white hover:bg-white/[0.05] rounded-full transition-colors ml-2"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Receipt Printable Canvas */}
        <div className="flex-1 overflow-y-auto p-6 layout-scrollbar bg-[#0f110e]">
          <div
            ref={printRef}
            className={`mx-auto bg-white text-black shadow-xl rounded-lg p-6 sm:p-8 transition-all ${
              printFormat === 'Thermal' ? 'max-w-sm text-xs font-mono' : 'max-w-2xl text-sm'
            }`}
          >
            {/* Clinic Header */}
            <div className="text-center border-b pb-4 mb-4 border-gray-300">
              <h1 className="font-bold text-xl uppercase tracking-wide text-gray-900">
                {settings.clinicName}
              </h1>
              <p className="text-xs text-gray-600 mt-0.5">{settings.tagline}</p>
              <p className="text-xs text-gray-700 mt-1">{settings.address}</p>
              <p className="text-xs text-gray-700">Phone: {settings.phone} • Email: {settings.email}</p>
              {settings.gstin && (
                <p className="text-xs font-semibold text-gray-800 mt-0.5">GSTIN: {settings.gstin}</p>
              )}
            </div>

            {/* Bill Meta Details */}
            <div className="grid grid-cols-2 gap-2 text-xs border-b pb-3 mb-3 border-gray-200">
              <div>
                <p><span className="text-gray-500 font-medium">Bill No:</span> <strong className="font-mono">{bill.billNumber}</strong></p>
                <p><span className="text-gray-500 font-medium">Date & Time:</span> {new Date(bill.date).toLocaleString('en-IN')}</p>
                <p><span className="text-gray-500 font-medium">Attending Doctor:</span> <strong>{bill.doctorName}</strong></p>
              </div>
              <div className="text-right">
                <p><span className="text-gray-500 font-medium">Patient:</span> <strong>{bill.patientName}</strong></p>
                <p><span className="text-gray-500 font-medium">Phone / UHID:</span> {bill.patientPhone} • {bill.patientUhid || 'N/A'}</p>
                <p><span className="text-gray-500 font-medium">Payment Mode:</span> {bill.paymentMethod} {bill.transactionRef ? `(${bill.transactionRef})` : ''}</p>
              </div>
            </div>

            {/* Items Table */}
            <table className="w-full text-left border-collapse my-3 text-xs">
              <thead>
                <tr className="border-y border-gray-300 bg-gray-50 text-gray-700 font-semibold">
                  <th className="py-2 px-1">#</th>
                  <th className="py-2 px-1">Item / Service</th>
                  <th className="py-2 px-1 text-center">Qty</th>
                  <th className="py-2 px-1 text-right">Rate</th>
                  {bill.discountTotal > 0 && <th className="py-2 px-1 text-right">Disc</th>}
                  {bill.taxTotal > 0 && <th className="py-2 px-1 text-center">Tax %</th>}
                  <th className="py-2 px-1 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {bill.items.map((item, idx) => (
                  <tr key={item.id || idx}>
                    <td className="py-1.5 px-1 text-gray-500">{idx + 1}</td>
                    <td className="py-1.5 px-1">
                      <div className="font-medium text-gray-900">{item.name}</div>
                      {item.batchNumber && (
                        <div className="text-[10px] text-gray-500">Batch: {item.batchNumber} {item.expiryDate ? `• Exp: ${item.expiryDate}` : ''}</div>
                      )}
                    </td>
                    <td className="py-1.5 px-1 text-center">{item.quantity}</td>
                    <td className="py-1.5 px-1 text-right font-mono">₹{item.unitPrice.toFixed(2)}</td>
                    {bill.discountTotal > 0 && (
                      <td className="py-1.5 px-1 text-right font-mono text-gray-600">
                        {item.discount > 0 ? `₹${item.discount.toFixed(2)}` : '-'}
                      </td>
                    )}
                    {bill.taxTotal > 0 && (
                      <td className="py-1.5 px-1 text-center font-mono text-gray-600">{item.taxRate}%</td>
                    )}
                    <td className="py-1.5 px-1 text-right font-mono font-semibold text-gray-900">
                      ₹{item.totalAmount.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Financial Summary Breakdown */}
            <div className="border-t border-gray-300 pt-3 flex justify-between gap-4">
              {/* UPI QR & Payment Info */}
              <div className="flex-1 max-w-[220px] text-center sm:text-left">
                {upiPayUrl && (
                  <div className="inline-block p-2 bg-gray-50 border border-gray-200 rounded-lg text-center">
                    <QRCodeSVG value={upiPayUrl} size={84} />
                    <p className="text-[9px] text-gray-600 font-medium mt-1">Scan to Pay via UPI</p>
                    <p className="text-[9px] text-gray-500 font-mono">{settings.upiId}</p>
                  </div>
                )}
              </div>

              {/* Totals */}
              <div className="w-56 space-y-1.5 text-xs">
                <div className="flex justify-between text-gray-600">
                  <span>Subtotal:</span>
                  <span className="font-mono text-gray-900">₹{bill.subtotal.toFixed(2)}</span>
                </div>
                {bill.discountTotal > 0 && (
                  <div className="flex justify-between text-gray-600">
                    <span>Discount:</span>
                    <span className="font-mono text-green-700">-₹{bill.discountTotal.toFixed(2)}</span>
                  </div>
                )}
                {bill.taxTotal > 0 && (
                  <>
                    <div className="flex justify-between text-gray-600 text-[11px]">
                      <span>CGST (50%):</span>
                      <span className="font-mono">₹{bill.cgstTotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-gray-600 text-[11px]">
                      <span>SGST (50%):</span>
                      <span className="font-mono">₹{bill.sgstTotal.toFixed(2)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between font-bold text-sm text-gray-900 pt-1.5 border-t border-gray-300">
                  <span>Grand Total:</span>
                  <span className="font-mono">₹{bill.grandTotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-gray-700 font-medium">
                  <span>Net paid:</span>
                  <span className="font-mono text-green-800">₹{clinicNetPaid(bill).toFixed(2)}</span>
                </div>
                {Boolean(bill.refundAmount) && (
                  <div className="flex justify-between text-gray-700">
                    <span>Refunded:</span><span className="font-mono">₹{bill.refundAmount?.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-xs pt-1 border-t border-gray-200">
                  <span className={balanceDue > 0 ? 'text-amber-800' : 'text-gray-700'}>Balance Due:</span>
                  <span className={balanceDue > 0 ? 'font-mono text-amber-800' : 'font-mono text-green-800'}>
                    ₹{balanceDue.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            {/* Terms & Footer */}
            <div className="mt-6 pt-3 border-t border-gray-200 text-[10px] text-gray-500 space-y-1">
              <p className="font-medium text-gray-700">Terms & Notes:</p>
              <p className="whitespace-pre-line leading-relaxed">{settings.termsAndConditions}</p>
              <div className="flex justify-between items-center pt-3 text-gray-400">
                <span>Authorized Signatory / Reception Desk</span>
                <span>Computer Generated Tax Invoice</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
