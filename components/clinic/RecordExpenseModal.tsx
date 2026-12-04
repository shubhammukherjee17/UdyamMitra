'use client';

import { useRef, useState } from 'react';
import { X, Receipt } from 'lucide-react';
import { clinicDate } from '@/lib/clinic/finance';
import { useClinicStore } from '@/store/useClinicStore';
import { clinicExpenseCategory } from '@/lib/clinic/operations';
import { ClinicExpenseCategory, ClinicPaymentMethod } from '@/types/clinic';

interface RecordExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function RecordExpenseModal({ isOpen, onClose }: RecordExpenseModalProps) {
  const { recordOperation } = useClinicStore();

  const [date, setDate] = useState<string>(() => clinicDate(new Date()));
  const [category, setCategory] = useState<ClinicExpenseCategory>('Medical Supplies');
  const [amount, setAmount] = useState<number | string>('');
  const [paymentMethod, setPaymentMethod] = useState<ClinicPaymentMethod>('UPI');
  const [paidTo, setPaidTo] = useState('');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError('');
    const numAmount = Number(amount) || 0;
    if (numAmount <= 0 || !paidTo.trim()) {
      setError('Please enter valid amount and payee name');
      return;
    }

    setIsSubmitting(true);
    try {
      requestId.current ??= crypto.randomUUID();
      const saved = await recordOperation({
        operation: 'expense', requestId: requestId.current,
        data: {
          date, category, amount: numAmount, paymentMethod, paidTo: paidTo.trim(),
          receiptNumber: receiptNumber.trim() || undefined, notes: notes.trim() || undefined,
        },
      });
      if (!saved) return;
      requestId.current = null;
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the expense.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Record Clinic Expense" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#171916] border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08] bg-[#1c1f1a]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-red-500/15 text-red-400 flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-heading font-bold text-sm text-white">Record Clinic Expense</h3>
              <p className="text-[11px] text-[#9A9C97]">Log day-to-day operational & medical costs</p>
            </div>
          </div>
          <button type="button" disabled={isSubmitting} onClick={onClose} className="p-1.5 text-[#9A9C97] hover:text-white rounded-full">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {error && <p role="alert" className="text-red-400">{error}</p>}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Expense Category *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ClinicExpenseCategory)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-2.5 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              >
                {clinicExpenseCategory.options.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Amount (₹) *</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 font-mono text-white font-bold focus:outline-none focus:border-[#54D68C]"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Paid To / Vendor *</label>
              <input
                type="text"
                placeholder="e.g. BSES, Landlord, Chemist"
                value={paidTo}
                onChange={(e) => setPaidTo(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
                required
              />
            </div>

            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-2.5 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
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
                <option value="UPI">UPI / QR</option>
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Credit Card">Credit Card</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Receipt / Voucher No.</label>
              <input
                type="text"
                placeholder="e.g. REC-2026-44"
                value={receiptNumber}
                onChange={(e) => setReceiptNumber(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] text-[#9A9C97] block mb-1">Notes / Description</label>
            <textarea
              rows={2}
              placeholder="Details regarding this expense..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-[#111310] border border-white/10 rounded-lg p-2 text-white focus:outline-none focus:border-[#54D68C]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/10">
            <button
              type="button"
              disabled={isSubmitting}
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
              {isSubmitting ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
