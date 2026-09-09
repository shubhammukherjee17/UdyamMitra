'use client';

import { useState } from 'react';
import { X, IndianRupee, CheckCircle2, User, Receipt } from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';
import { ClinicBill, ClinicPaymentMethod } from '@/types/clinic';

interface CollectPaymentModalProps {
  bill: ClinicBill | null;
  isOpen: boolean;
  onClose: () => void;
}

export function CollectPaymentModal({ bill, isOpen, onClose }: CollectPaymentModalProps) {
  const { collectPayment, settings } = useClinicStore();

  const [amount, setAmount] = useState<number | string>(bill?.balanceDue || 0);
  const [paymentMethod, setPaymentMethod] = useState<ClinicPaymentMethod>('Cash');
  const [transactionRef, setTransactionRef] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen || !bill) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = Number(amount) || 0;
    if (numAmount <= 0) {
      alert('Please enter a valid payment amount');
      return;
    }
    if (numAmount > bill.balanceDue) {
      alert(`Amount cannot exceed the balance due of ₹${bill.balanceDue}`);
      return;
    }

    setIsSubmitting(true);
    try {
      await collectPayment({
        billId: bill.id,
        billNumber: bill.billNumber,
        patientId: bill.patientId,
        patientName: bill.patientName,
        amount: numAmount,
        paymentMethod,
        transactionRef: transactionRef.trim() || undefined,
        paymentDate: new Date().toISOString(),
        recordedBy: settings.activeRole,
        notes: notes.trim() || 'Outstanding payment collection'
      });
      onClose();
    } catch (err) {
      console.error(err);
      alert('Failed to record payment');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#171916] border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08] bg-[#1c1f1a]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#54D68C]/15 text-[#54D68C] flex items-center justify-center">
              <IndianRupee className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-heading font-bold text-sm text-white">Collect Outstanding Payment</h3>
              <p className="text-[11px] text-[#9A9C97]">Bill #{bill.billNumber}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-[#9A9C97] hover:text-white rounded-full">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {/* Patient Card Info */}
          <div className="p-3 rounded-xl bg-black/30 border border-white/5 space-y-1.5">
            <div className="flex justify-between text-[#9A9C97]">
              <span>Patient:</span>
              <strong className="text-white">{bill.patientName}</strong>
            </div>
            <div className="flex justify-between text-[#9A9C97]">
              <span>Total Invoice Amount:</span>
              <span className="font-mono text-white">₹{bill.grandTotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-[#9A9C97]">
              <span>Already Paid:</span>
              <span className="font-mono text-[#54D68C]">₹{bill.amountPaid.toFixed(2)}</span>
            </div>
            <div className="flex justify-between font-bold pt-1 border-t border-white/10 text-white">
              <span className="text-[#FFB871]">Current Balance Due:</span>
              <span className="font-mono text-[#FFB871] text-sm">₹{bill.balanceDue.toFixed(2)}</span>
            </div>
          </div>

          <div>
            <label className="text-[11px] text-[#9A9C97] block mb-1">Collection Amount (₹) *</label>
            <div className="relative">
              <span className="absolute left-3 top-2.5 font-bold text-[#54D68C]">₹</span>
              <input
                type="number"
                min="1"
                max={bill.balanceDue}
                step="0.01"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full bg-[#111310] border border-white/10 rounded-lg pl-8 pr-3 py-2 text-sm text-white font-mono font-bold focus:outline-none focus:border-[#54D68C]"
                required
              />
            </div>
            <div className="flex gap-2 mt-1.5">
              <button
                type="button"
                onClick={() => setAmount(bill.balanceDue)}
                className="text-[10px] text-[#54D68C] hover:underline"
              >
                Pay Full Due (₹{bill.balanceDue})
              </button>
              {bill.balanceDue > 500 && (
                <button
                  type="button"
                  onClick={() => setAmount(Math.round(bill.balanceDue / 2))}
                  className="text-[10px] text-[#FFB871] hover:underline"
                >
                  Pay 50% (₹{Math.round(bill.balanceDue / 2)})
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as ClinicPaymentMethod)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-2.5 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              >
                <option value="Cash">Cash</option>
                <option value="UPI">UPI / QR</option>
                <option value="Credit Card">Credit Card</option>
                <option value="Debit Card">Debit Card</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Transaction Ref ID</label>
              <input
                type="text"
                placeholder="UPI ref / TXN ID"
                value={transactionRef}
                onChange={(e) => setTransactionRef(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-2.5 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] text-[#9A9C97] block mb-1">Notes (Optional)</label>
            <input
              type="text"
              placeholder="e.g. Cleared at follow-up visit"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs text-[#9A9C97] hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-full bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs shadow-md transition-all"
            >
              {isSubmitting ? 'Recording...' : 'Confirm Payment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
