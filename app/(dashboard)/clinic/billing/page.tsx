'use client';

import { useState, useMemo, useRef } from 'react';
import {
  Receipt,
  Plus,
  Search,
  Filter,
  Printer,
  Ban,
  RotateCcw,
  IndianRupee,
  Calendar,
  User,
  Stethoscope,
  ChevronRight,
  Download
} from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';
import { ClinicNav } from '@/components/clinic/ClinicNav';
import { CreateBillModal } from '@/components/clinic/CreateBillModal';
import { BillReceiptModal } from '@/components/clinic/BillReceiptModal';
import { CollectPaymentModal } from '@/components/clinic/CollectPaymentModal';
import { ClinicBill, ClinicPaymentStatus, ClinicPaymentMethod } from '@/types/clinic';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { usePermission } from '@/hooks/useAuth';
import { clinicBalanceDue, clinicCents, clinicNetPaid, clinicNetTotal, clinicPaymentMethod } from '@/lib/clinic/settlement';
import { workspaceRevision } from '@/lib/workspace/revision';

export default function ClinicBillingPage() {
  const { bills, doctors, settleBill } = useClinicStore();
  const canEdit = usePermission('clinic', 'edit');

  const [isNewBillOpen, setIsNewBillOpen] = useState(false);
  const [selectedReceiptBill, setSelectedReceiptBill] = useState<ClinicBill | null>(null);
  const [selectedPaymentBill, setSelectedPaymentBill] = useState<ClinicBill | null>(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [doctorFilter, setDoctorFilter] = useState<string>('all');
  const [methodFilter, setMethodFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('all');

  // Refund / Cancel Modal States
  const [refundBillId, setRefundBillId] = useState<string | null>(null);
  const [refundAmount, setRefundAmount] = useState<number>(0);
  const [refundReason, setRefundReason] = useState<string>('');
  const [refundMethod, setRefundMethod] = useState<ClinicPaymentMethod>('Cash');

  const [cancelBillId, setCancelBillId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState<string>('');
  const [settlementError, setSettlementError] = useState('');
  const [settlementSaving, setSettlementSaving] = useState(false);
  const settlementRequest = useRef<string | null>(null);
  const submitting = useRef(false);

  function openReversal(bill: ClinicBill, action: 'refund' | 'cancel') {
    settlementRequest.current = null;
    setSettlementError('');
    if (action === 'refund') {
      setRefundBillId(bill.id);
      setRefundAmount(clinicNetPaid(bill));
      setRefundMethod(bill.paymentMethod);
      setRefundReason('');
    } else {
      setCancelBillId(bill.id);
      setCancelReason('');
    }
  }

  // Filtered bills
  const filteredBills = useMemo(() => {
    return bills.filter((b) => {
      // Search
      const q = searchTerm.toLowerCase().trim();
      const matchSearch =
        !q ||
        b.billNumber.toLowerCase().includes(q) ||
        b.patientName.toLowerCase().includes(q) ||
        b.patientPhone.includes(q) ||
        (b.patientUhid && b.patientUhid.toLowerCase().includes(q));

      // Status
      const matchStatus = statusFilter === 'all' || b.paymentStatus === statusFilter;

      // Doctor
      const matchDoctor = doctorFilter === 'all' || b.doctorId === doctorFilter;

      // Method
      const matchMethod = methodFilter === 'all' || b.paymentMethod === methodFilter;

      // Date
      let matchDate = true;
      if (dateFilter === 'today') {
        const todayStr = new Date().toISOString().split('T')[0];
        matchDate = b.date.startsWith(todayStr);
      } else if (dateFilter === 'this_month') {
        const thisMonthStr = new Date().toISOString().slice(0, 7);
        matchDate = b.date.startsWith(thisMonthStr);
      }

      return matchSearch && matchStatus && matchDoctor && matchMethod && matchDate;
    });
  }, [bills, searchTerm, statusFilter, doctorFilter, methodFilter, dateFilter]);

  // Aggregate stats
  const totalBilled = filteredBills.reduce((sum, bill) => sum + clinicNetTotal(bill), 0);
  const totalCollected = filteredBills.reduce((sum, bill) => sum + clinicNetPaid(bill), 0);
  const totalDue = filteredBills.reduce((sum, bill) => sum + clinicBalanceDue(bill), 0);

  async function confirmReversal(action: 'refund' | 'cancel') {
    if (submitting.current || !canEdit) return;
    const id = action === 'refund' ? refundBillId : cancelBillId;
    const bill = bills.find(record => record.id === id);
    if (!bill) return;
    const isCurrent = workspaceRevision.capture();
    setSettlementError('');
    try {
      const reason = (action === 'refund' ? refundReason : cancelReason).trim();
      if (!reason) throw new Error('Enter a reason.');
      if (action === 'refund' && (!clinicCents(refundAmount) || refundAmount > clinicNetPaid(bill))) {
        throw new Error(`Enter a refund from ₹0.01 to ₹${clinicNetPaid(bill).toFixed(2)}.`);
      }
      submitting.current = true;
      setSettlementSaving(true);
      settlementRequest.current ??= crypto.randomUUID();
      const common = { billId: bill.id, requestId: settlementRequest.current, reason };
      const saved = await settleBill(action === 'refund' ? {
        ...common, action, amount: refundAmount, paymentMethod: refundMethod,
      } : { ...common, action });
      if (saved && isCurrent()) {
        setRefundBillId(null);
        setCancelBillId(null);
      }
    } catch (error) {
      if (isCurrent()) setSettlementError(error instanceof Error ? error.message : 'Could not confirm the change.');
    } finally {
      submitting.current = false;
      if (isCurrent()) setSettlementSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <ClinicNav onOpenNewBill={() => setIsNewBillOpen(true)} />

      {/* Summary KPI Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-md">
          <div className="text-[11px] font-medium text-[#9A9C97] mb-1">Total Filtered Invoices</div>
          <div className="font-mono text-xl font-bold text-white tracking-tight flex items-center">
            <AnimatedNumber value={totalBilled} prefix="₹" format="decimal" />
          </div>
          <div className="text-[10px] text-[#9A9C97] mt-1 flex items-center gap-1">
            <AnimatedNumber value={filteredBills.length} format="integer" /> patient bills
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-[#171916] border border-[#54D68C]/20 shadow-md">
          <div className="text-[11px] font-medium text-[#54D68C] mb-1">Total Amount Collected</div>
          <div className="font-mono text-xl font-bold text-[#54D68C] tracking-tight flex items-center">
            <AnimatedNumber value={totalCollected} prefix="₹" format="decimal" />
          </div>
          <div className="text-[10px] text-[#9A9C97] mt-1">Cash, UPI & Card settled</div>
        </div>

        <div className="p-4 rounded-2xl bg-[#171916] border border-[#FF8A34]/20 shadow-md">
          <div className="text-[11px] font-medium text-[#FFB871] mb-1">Total Balance Due</div>
          <div className="font-mono text-xl font-bold text-[#FFB871] tracking-tight flex items-center">
            <AnimatedNumber value={totalDue} prefix="₹" format="decimal" />
          </div>
          <div className="text-[10px] text-[#9A9C97] mt-1">Pending collection</div>
        </div>
      </div>

      {/* Filters & Actions Bar */}
      <div className="p-4 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-md space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Search Box */}
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-[#9A9C97] absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search bill number, patient name or phone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-[#111310] border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-[#75777F] focus:outline-none focus:border-[#54D68C]"
            />
          </div>

          <div className="flex items-center flex-wrap gap-2 text-xs">
            {/* Payment Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-[#111310] border border-white/10 text-white rounded-xl px-3 py-2 focus:outline-none focus:border-[#54D68C]"
            >
              <option value="all">All Statuses</option>
              <option value="paid">Paid</option>
              <option value="partially_paid">Partially Paid</option>
              <option value="pending">Pending</option>
              <option value="refunded">Refunded</option>
              <option value="cancelled">Cancelled</option>
            </select>

            {/* Doctor Filter */}
            <select
              value={doctorFilter}
              onChange={(e) => setDoctorFilter(e.target.value)}
              className="bg-[#111310] border border-white/10 text-white rounded-xl px-3 py-2 focus:outline-none focus:border-[#54D68C]"
            >
              <option value="all">All Doctors</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            {/* Method Filter */}
            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
              className="bg-[#111310] border border-white/10 text-white rounded-xl px-3 py-2 focus:outline-none focus:border-[#54D68C]"
            >
              <option value="all">All Payment Modes</option>
              <option value="UPI">UPI / QR</option>
              <option value="Cash">Cash</option>
              <option value="Credit Card">Credit Card</option>
              <option value="Debit Card">Debit Card</option>
              <option value="Bank Transfer">Bank Transfer</option>
            </select>

            <button
              onClick={() => setIsNewBillOpen(true)}
              className="flex items-center gap-1.5 bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs px-4 py-2 rounded-full transition-all shadow-md"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Create Bill</span>
            </button>
          </div>
        </div>
      </div>

      {/* Invoices Master Table */}
      <div className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-lg">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-heading font-bold text-sm text-white">Patient Invoices & Receipts</h3>
            <p className="text-[11px] text-[#9A9C97]">Full audit trail of billed clinic consultations & medicines</p>
          </div>
          <span className="text-xs text-[#9A9C97] font-mono">{filteredBills.length} records</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[#9A9C97] bg-white/[0.02]">
                <th className="py-3 px-3 font-semibold">Bill #</th>
                <th className="py-3 px-3 font-semibold">Date</th>
                <th className="py-3 px-3 font-semibold">Patient & UHID</th>
                <th className="py-3 px-3 font-semibold">Doctor</th>
                <th className="py-3 px-3 font-semibold">Payment Mode</th>
                <th className="py-3 px-3 font-semibold text-right">Total (₹)</th>
                <th className="py-3 px-3 font-semibold text-right">Paid (₹)</th>
                <th className="py-3 px-3 font-semibold text-right">Due (₹)</th>
                <th className="py-3 px-3 font-semibold text-center">Status</th>
                <th className="py-3 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filteredBills.length === 0 ? (
                <tr>
                  <td colSpan={10} className="text-center py-8 text-xs text-[#9A9C97]">
                    No clinic bills found matching filter criteria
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
                    <td className="py-3 px-3 text-[#9A9C97]">
                      {new Date(bill.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-white">{bill.patientName}</div>
                      <span className="text-[10px] text-[#9A9C97]">{bill.patientPhone} • {bill.patientUhid}</span>
                    </td>
                    <td className="py-3 px-3 text-[#9A9C97]">{bill.doctorName}</td>
                    <td className="py-3 px-3 text-[#9A9C97]">
                      <span className="px-2 py-0.5 rounded bg-black/40 border border-white/5 text-[10px]">
                        {bill.paymentMethod}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-white">
                      ₹{bill.grandTotal.toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-[#54D68C]">
                      ₹{clinicNetPaid(bill).toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold text-[#FFB871]">
                      ₹{clinicBalanceDue(bill).toFixed(2)}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          bill.paymentStatus === 'paid'
                            ? 'bg-[#54D68C]/15 text-[#54D68C] border border-[#54D68C]/30'
                            : bill.paymentStatus === 'partially_paid'
                            ? 'bg-[#FFB871]/15 text-[#FFB871] border border-[#FF8A34]/30'
                            : bill.paymentStatus === 'cancelled'
                            ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                            : 'bg-yellow-500/15 text-yellow-400 border border-yellow-500/30'
                        }`}
                      >
                        {bill.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right space-x-1.5 whitespace-nowrap">
                      {/* Print Button */}
                      <button
                        onClick={() => setSelectedReceiptBill(bill)}
                        title="Print Receipt"
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white transition-colors"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>

                      {/* Collect Due Button */}
                      {canEdit && clinicBalanceDue(bill) > 0 && (
                        <button
                          onClick={() => setSelectedPaymentBill(bill)}
                          title="Collect Due Payment"
                          className="px-2 py-1 rounded-lg bg-[#54D68C]/15 hover:bg-[#54D68C]/25 text-[#54D68C] text-[11px] font-semibold border border-[#54D68C]/30"
                        >
                          Collect Due
                        </button>
                      )}

                      {/* Refund Trigger */}
                      {canEdit && clinicNetPaid(bill) > 0 && bill.paymentStatus !== 'cancelled' && (
                        <button
                          onClick={() => openReversal(bill, 'refund')}
                          title="Issue Refund / Credit Note"
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-amber-500/20 text-[#FFB871] transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {/* Cancel Trigger */}
                      {canEdit && clinicNetPaid(bill) === 0 && bill.paymentStatus !== 'cancelled' && bill.paymentStatus !== 'refunded' && (
                        <button
                          onClick={() => openReversal(bill, 'cancel')}
                          title="Cancel Invoice"
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-red-500/20 text-red-400 transition-colors"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Refund Prompt Modal */}
      {refundBillId && (
        <div role="dialog" aria-modal="true" aria-labelledby="clinic-refund-title" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-[#171916] border border-white/10 rounded-2xl p-5 space-y-4 text-xs">
            <h3 id="clinic-refund-title" className="font-heading font-bold text-sm text-white">Issue Refund / Credit Note</h3>
            <p className="text-[#9A9C97]">Record money already returned to the patient. The same amount is credited against the bill.</p>
            {settlementError && <p role="alert" className="text-red-300">{settlementError}</p>}
            <fieldset disabled={settlementSaving} className="space-y-4">
            <div>
              <label htmlFor="clinic-refund-amount" className="text-[11px] text-[#9A9C97] block mb-1">Refund Amount (₹)</label>
              <input
                type="number"
                id="clinic-refund-amount"
                min="0.01"
                step="0.01"
                value={refundAmount}
                onChange={(e) => setRefundAmount(Number(e.target.value))}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>
            <label className="grid gap-1 text-[11px] text-[#9A9C97]">
              Refund method
              <select value={refundMethod} onChange={event => setRefundMethod(clinicPaymentMethod.parse(event.target.value))} className="rounded-lg bg-[#111310] px-3 py-2 text-white border border-white/10">
                {clinicPaymentMethod.options.map(method => <option key={method}>{method}</option>)}
              </select>
            </label>
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Refund Reason</label>
              <input
                type="text"
                placeholder="e.g. Appointment cancelled by patient"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                onClick={() => setRefundBillId(null)}
                className="px-3 py-1.5 text-xs text-[#9A9C97]"
              >
                Cancel
              </button>
              <button
                onClick={() => void confirmReversal('refund')}
                className="px-4 py-1.5 rounded-lg bg-[#FFB871] text-black font-bold text-xs"
              >
                {settlementSaving ? 'Recording…' : 'Confirm Refund'}
              </button>
            </div>
            </fieldset>
          </div>
        </div>
      )}

      {/* Cancel Bill Prompt Modal */}
      {cancelBillId && (
        <div role="dialog" aria-modal="true" aria-labelledby="clinic-cancel-title" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-[#171916] border border-white/10 rounded-2xl p-5 space-y-4 text-xs">
            <h3 id="clinic-cancel-title" className="font-heading font-bold text-sm text-red-400">Cancel Invoice Audit</h3>
            <p className="text-[#9A9C97]">Cancellation removes the balance due. Record any returned goods through pharmacy stock adjustments.</p>
            {settlementError && <p role="alert" className="text-red-300">{settlementError}</p>}
            <fieldset disabled={settlementSaving} className="space-y-4">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Cancellation Reason</label>
              <input
                type="text"
                placeholder="e.g. Duplicate entry by mistake"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                onClick={() => setCancelBillId(null)}
                className="px-3 py-1.5 text-xs text-[#9A9C97]"
              >
                Go Back
              </button>
              <button
                onClick={() => void confirmReversal('cancel')}
                className="px-4 py-1.5 rounded-lg bg-red-500 text-white font-bold text-xs"
              >
                {settlementSaving ? 'Cancelling…' : 'Cancel Bill'}
              </button>
            </div>
            </fieldset>
          </div>
        </div>
      )}

      {/* Modals */}
      <CreateBillModal
        isOpen={isNewBillOpen}
        onClose={() => setIsNewBillOpen(false)}
        onBillCreated={(bill) => setSelectedReceiptBill(bill)}
      />

      <BillReceiptModal
        bill={selectedReceiptBill}
        isOpen={!!selectedReceiptBill}
        onClose={() => setSelectedReceiptBill(null)}
      />

      <CollectPaymentModal
        bill={selectedPaymentBill}
        isOpen={!!selectedPaymentBill}
        onClose={() => setSelectedPaymentBill(null)}
      />
    </div>
  );
}
