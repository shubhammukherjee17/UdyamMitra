'use client';

import { useState, useMemo } from 'react';
import { format, parseISO } from 'date-fns';
import {
  ClockAlert,
  Search,
  IndianRupee,
  Share2,
  Calendar,
  User,
  ArrowRight,
  Receipt,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';
import { ClinicNav } from '@/components/clinic/ClinicNav';
import { CollectPaymentModal } from '@/components/clinic/CollectPaymentModal';
import { BillReceiptModal } from '@/components/clinic/BillReceiptModal';
import { ClinicBill } from '@/types/clinic';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { usePermission } from '@/hooks/useAuth';
import { clinicBalanceDue, clinicBillAge, clinicNetPaid } from '@/lib/clinic/settlement';

export default function ClinicOutstandingPage() {
  const { bills, settings } = useClinicStore();
  const canEdit = usePermission('clinic', 'edit');

  const [searchQuery, setSearchQuery] = useState('');
  const [agingFilter, setAgingFilter] = useState<'all' | 'under7' | '7to30' | 'over30'>('all');
  const [selectedPaymentBill, setSelectedPaymentBill] = useState<ClinicBill | null>(null);
  const [selectedReceiptBill, setSelectedReceiptBill] = useState<ClinicBill | null>(null);

  const today = format(new Date(), 'yyyy-MM-dd');
  const outstandingBills = useMemo(() => {
    const referenceDate = parseISO(today);
    return bills.filter(bill => clinicBalanceDue(bill) > 0)
      .map(bill => ({ ...bill, ageDays: clinicBillAge(bill.date, referenceDate) }));
  }, [bills, today]);

  const agingTotals = useMemo(() => {
    let under7 = 0;
    let b7to30 = 0;
    let over30 = 0;

    outstandingBills.forEach((b) => {
      const days = b.ageDays;
      if (days <= 7) under7 += b.balanceDue;
      else if (days <= 30) b7to30 += b.balanceDue;
      else over30 += b.balanceDue;
    });

    return {
      total: under7 + b7to30 + over30,
      under7,
      b7to30,
      over30
    };
  }, [outstandingBills]);

  const filteredBills = useMemo(() => {
    return outstandingBills.filter((b) => {
      const q = searchQuery.toLowerCase().trim();
      const matchSearch =
        !q ||
        b.billNumber.toLowerCase().includes(q) ||
        b.patientName.toLowerCase().includes(q) ||
        b.patientPhone.includes(q) ||
        (b.patientUhid && b.patientUhid.toLowerCase().includes(q));

      const days = b.ageDays;
      let matchAging = true;
      if (agingFilter === 'under7') matchAging = days <= 7;
      else if (agingFilter === '7to30') matchAging = days > 7 && days <= 30;
      else if (agingFilter === 'over30') matchAging = days > 30;

      return matchSearch && matchAging;
    });
  }, [outstandingBills, searchQuery, agingFilter]);

  const handleSendReminder = (bill: ClinicBill) => {
    const text = encodeURIComponent(
      `Dear ${bill.patientName}, this is a gentle reminder from ${settings.clinicName || 'our clinic'} regarding your pending balance of ₹${bill.balanceDue.toFixed(2)} on Bill #${bill.billNumber}. Kindly settle at the reception or via UPI: ${settings.upiId || 'clinic reception'}. Thank you.`
    );
    window.open(`https://wa.me/${bill.patientPhone.replace(/[^0-9]/g, '')}?text=${text}`, '_blank');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <ClinicNav />

      {/* Header & Aging Metric Cards */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#9A9C97] flex items-center gap-1.5 font-mono">
            <ClockAlert className="w-3.5 h-3.5 text-[#FFB871]" />
            <span>Accounts Receivable & Payment Aging</span>
          </h2>
          <span className="text-xs text-[#FFB871] font-mono font-bold flex items-center gap-1">
            Total Outstanding: <AnimatedNumber value={agingTotals.total} prefix="₹" format="decimal" />
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <button
            onClick={() => setAgingFilter('all')}
            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
              agingFilter === 'all'
                ? 'bg-[#171916] border-[#54D68C]/50 shadow-md ring-1 ring-[#54D68C]/20'
                : 'bg-[#171916] border-white/[0.08] hover:border-white/20'
            }`}
          >
            <div className="text-[11px] font-medium text-[#9A9C97] mb-1">Total Outstanding</div>
            <div className="font-mono text-xl font-bold text-white flex items-center">
              <AnimatedNumber value={agingTotals.total} prefix="₹" format="decimal" />
            </div>
            <div className="text-[10px] text-[#9A9C97] mt-1 flex items-center gap-1">
              <AnimatedNumber value={outstandingBills.length} format="integer" /> unpaid bills
            </div>
          </button>

          <button
            onClick={() => setAgingFilter('under7')}
            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
              agingFilter === 'under7'
                ? 'bg-[#171916] border-[#54D68C]/50 shadow-md ring-1 ring-[#54D68C]/20'
                : 'bg-[#171916] border-white/[0.08] hover:border-white/20'
            }`}
          >
            <div className="text-[11px] font-medium text-[#54D68C] mb-1">0–7 Days (Current)</div>
            <div className="font-mono text-xl font-bold text-[#54D68C] flex items-center">
              <AnimatedNumber value={agingTotals.under7} prefix="₹" format="decimal" />
            </div>
            <div className="text-[10px] text-[#9A9C97] mt-1">Normal credit window</div>
          </button>

          <button
            onClick={() => setAgingFilter('7to30')}
            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
              agingFilter === '7to30'
                ? 'bg-[#171916] border-[#FF8A34]/50 shadow-md ring-1 ring-[#FF8A34]/20'
                : 'bg-[#171916] border-white/[0.08] hover:border-white/20'
            }`}
          >
            <div className="text-[11px] font-medium text-[#FFB871] mb-1">8–30 Days (Follow Up)</div>
            <div className="font-mono text-xl font-bold text-[#FFB871] flex items-center">
              <AnimatedNumber value={agingTotals.b7to30} prefix="₹" format="decimal" />
            </div>
            <div className="text-[10px] text-[#FFB871] mt-1">Send WhatsApp reminder</div>
          </button>

          <button
            onClick={() => setAgingFilter('over30')}
            className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
              agingFilter === 'over30'
                ? 'bg-[#171916] border-red-500/50 shadow-md ring-1 ring-red-500/20'
                : 'bg-[#171916] border-white/[0.08] hover:border-white/20'
            }`}
          >
            <div className="text-[11px] font-medium text-red-400 mb-1">&gt; 30 Days (Critical)</div>
            <div className="font-mono text-xl font-bold text-red-400 flex items-center">
              <AnimatedNumber value={agingTotals.over30} prefix="₹" format="decimal" />
            </div>
            <div className="text-[10px] text-red-400 mt-1">Direct intervention required</div>
          </button>
        </div>
      </div>

      {/* Outstanding Bills Table */}
      <div className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="font-heading font-bold text-sm text-white">Unpaid Clinic Bills</h3>
            <p className="text-[11px] text-[#9A9C97]">Instant payment settlement and reminder dispatch</p>
          </div>

          <div className="relative min-w-[240px]">
            <Search className="w-4 h-4 text-[#9A9C97] absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search patient name, phone or bill #..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#111310] border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-[#75777F] focus:outline-none focus:border-[#54D68C]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[#9A9C97] bg-white/[0.02]">
                <th className="py-3 px-3 font-semibold">Bill #</th>
                <th className="py-3 px-3 font-semibold">Patient Name</th>
                <th className="py-3 px-3 font-semibold">Phone / UHID</th>
                <th className="py-3 px-3 font-semibold">Doctor</th>
                <th className="py-3 px-3 font-semibold text-right">Invoice Total</th>
                <th className="py-3 px-3 font-semibold text-right">Already Paid</th>
                <th className="py-3 px-3 font-semibold text-right">Outstanding Due</th>
                <th className="py-3 px-3 font-semibold text-center">Age (Days)</th>
                <th className="py-3 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filteredBills.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-8 text-xs text-[#9A9C97]">
                    🎉 Excellent! No outstanding unpaid bills matching this aging filter.
                  </td>
                </tr>
              ) : (
                filteredBills.map((bill) => (
                  <tr key={bill.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-white">
                      <button
                        onClick={() => setSelectedReceiptBill(bill)}
                        className="hover:text-[#54D68C] hover:underline"
                      >
                        {bill.billNumber}
                      </button>
                    </td>
                    <td className="py-3 px-3 font-medium text-white">{bill.patientName}</td>
                    <td className="py-3 px-3 text-[#9A9C97]">
                      {bill.patientPhone} • {bill.patientUhid || 'N/A'}
                    </td>
                    <td className="py-3 px-3 text-[#9A9C97]">{bill.doctorName}</td>
                    <td className="py-3 px-3 text-right font-mono text-white">
                      ₹{bill.grandTotal.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-[#54D68C]">
                      ₹{clinicNetPaid(bill).toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-[#FFB871]">
                      ₹{bill.balanceDue.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                          bill.ageDays > 30
                            ? 'bg-red-500/20 text-red-400'
                            : bill.ageDays >= 7
                            ? 'bg-[#FF8A34]/20 text-[#FFB871]'
                            : 'bg-[#54D68C]/20 text-[#54D68C]'
                        }`}
                      >
                        {bill.ageDays} {bill.ageDays === 1 ? 'day' : 'days'}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right space-x-1.5 whitespace-nowrap">
                      {canEdit && <button
                        onClick={() => setSelectedPaymentBill(bill)}
                        className="px-3 py-1 rounded-lg bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] text-xs font-bold transition-colors shadow-sm"
                      >
                        Collect Payment
                      </button>}
                      <button
                        onClick={() => handleSendReminder(bill)}
                        title="Send WhatsApp Reminder"
                        className="p-1.5 rounded-lg bg-[#25D366]/20 hover:bg-[#25D366]/30 text-[#25D366] transition-colors border border-[#25D366]/30"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modals */}
      <CollectPaymentModal
        bill={selectedPaymentBill}
        isOpen={!!selectedPaymentBill}
        onClose={() => setSelectedPaymentBill(null)}
      />

      <BillReceiptModal
        bill={selectedReceiptBill}
        isOpen={!!selectedReceiptBill}
        onClose={() => setSelectedReceiptBill(null)}
      />
    </div>
  );
}
