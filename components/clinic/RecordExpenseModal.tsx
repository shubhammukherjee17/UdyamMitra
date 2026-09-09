'use client';

import { useState } from 'react';
import { X, IndianRupee, Tag, CheckCircle2, Receipt } from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';
import { ClinicExpenseCategory, ClinicPaymentMethod } from '@/types/clinic';

interface RecordExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const clinicExpenseCategories: ClinicExpenseCategory[] = [
  'Medicines',
  'Medical Supplies',
  'Equipment',
  'Rent',
  'Electricity',
  'Internet',
  'Staff Salaries',
  'Doctor Payouts',
  'Maintenance',
  'Cleaning',
  'Marketing',
  'Software',
  'Professional Fees',
  'Transportation',
  'Miscellaneous'
];

export function RecordExpenseModal({ isOpen, onClose }: RecordExpenseModalProps) {
  const { addExpense } = useClinicStore();

  const [date, setDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [category, setCategory] = useState<ClinicExpenseCategory>('Medical Supplies');
  const [amount, setAmount] = useState<number | string>('');
  const [paymentMethod, setPaymentMethod] = useState<ClinicPaymentMethod>('UPI');
  const [paidTo, setPaidTo] = useState('');
  const [receiptNumber, setReceiptNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = Number(amount) || 0;
    if (numAmount <= 0 || !paidTo.trim()) {
      alert('Please enter valid amount and payee name');
      return;
    }

    setIsSubmitting(true);
    try {
      await addExpense({
        date: new Date(date).toISOString(),
        category,
        amount: numAmount,
        paymentMethod,
        paidTo: paidTo.trim(),
        receiptNumber: receiptNumber.trim() || undefined,
        notes: notes.trim() || undefined
      });
      onClose();
    } catch (err) {
      console.error(err);
      alert('Failed to record expense');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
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
          <button onClick={onClose} className="p-1.5 text-[#9A9C97] hover:text-white rounded-full">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Expense Category *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ClinicExpenseCategory)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-2.5 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              >
                {clinicExpenseCategories.map((c) => (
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
                min="1"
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
