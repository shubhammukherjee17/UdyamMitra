'use client';

import { useState, useMemo } from 'react';
import {
  FileText,
  Printer,
  Download,
  Calendar,
  IndianRupee,
  CheckCircle2,
  Stethoscope,
  Package,
  TrendingUp,
  Receipt
} from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';
import { clinicBalanceDue, clinicNetPaid, clinicNetTotal, clinicPaymentValue } from '@/lib/clinic/settlement';
import { ClinicNav } from '@/components/clinic/ClinicNav';

export default function ClinicReportsPage() {
  const { bills, payments, expenses, inventory, doctors, settings } = useClinicStore();

  const [reportType, setReportType] = useState<'day_end' | 'doctor_wise' | 'service_sales' | 'inventory_val'>('day_end');
  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]);

  // Day End Computations
  const dayEndStats = useMemo(() => {
    const dayBills = bills.filter((b) => b.date.startsWith(selectedDate) && b.paymentStatus !== 'cancelled');
    const totalRev = dayBills.reduce((sum, b) => sum + clinicNetTotal(b), 0);
    const dayPayments = payments.filter((p) => p.paymentDate.startsWith(selectedDate));
    const totalColl = dayPayments.reduce((sum, p) => sum + clinicPaymentValue(p), 0);
    const totalDue = dayBills.reduce((sum, b) => sum + clinicBalanceDue(b), 0);
    const dayExp = expenses.filter((e) => e.date.startsWith(selectedDate));
    const totalExp = dayExp.reduce((sum, e) => sum + e.amount, 0);
    const netCash = totalColl - totalExp;

    return {
      billsCount: dayBills.length,
      totalRev,
      totalColl,
      totalDue,
      totalExp,
      netCash,
      dayBills,
      dayExp
    };
  }, [bills, payments, expenses, selectedDate]);

  const handlePrint = () => {
    window.print();
  };

  const handleExportCsv = () => {
    let rows: (string | number)[][] = [];

    if (reportType === 'day_end') {
      rows = [
        ['DAY-END CLINIC SUMMARY REPORT', selectedDate],
        ['Clinic', settings.clinicName],
        [],
        ['Metric', 'Value'],
        ['Total Bills Generated', dayEndStats.billsCount],
        ['Total Revenue (₹)', dayEndStats.totalRev.toFixed(2)],
        ['Total Collected (₹)', dayEndStats.totalColl.toFixed(2)],
        ['Outstanding Due (₹)', dayEndStats.totalDue.toFixed(2)],
        ['Total Expenses (₹)', dayEndStats.totalExp.toFixed(2)],
        ['Net Cash Flow (₹)', dayEndStats.netCash.toFixed(2)],
        [],
        ['BILLS GENERATED'],
        ['Bill #', 'Patient', 'Doctor', 'Grand Total', 'Paid', 'Due', 'Status'],
        ...dayEndStats.dayBills.map((b) => [
          b.billNumber,
          b.patientName,
          b.doctorName || 'Clinic General',
          b.grandTotal.toFixed(2),
          clinicNetPaid(b).toFixed(2),
          clinicBalanceDue(b).toFixed(2),
          b.paymentStatus
        ])
      ];
    } else {
      rows = [
        ['CLINIC REPORT', reportType],
        ['Generated', new Date().toLocaleString()],
        [],
        ['Doctor', 'Consultation Fee', 'Share %', 'Total Consultations', 'Revenue Generated'],
        ...doctors.map((d) => [d.name, d.consultationFee, `${d.commissionPercentage}%`, d.totalConsultations || 0, d.totalRevenueGenerated || 0])
      ];
    }

    const csvContent = 'data:text/csv;charset=utf-8,' + rows.map((e) => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Clinic_Report_${reportType}_${selectedDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <ClinicNav />

      {/* Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-md print:hidden">
        <div className="flex items-center gap-3">
          <div className="flex p-1 bg-black/40 border border-white/10 rounded-xl text-xs">
            <button
              onClick={() => setReportType('day_end')}
              className={`px-3.5 py-2 rounded-lg font-bold transition-all ${
                reportType === 'day_end' ? 'bg-[#54D68C] text-[#062E1B]' : 'text-[#9A9C97] hover:text-white'
              }`}
            >
              Day-End Z-Report
            </button>
            <button
              onClick={() => setReportType('doctor_wise')}
              className={`px-3.5 py-2 rounded-lg font-bold transition-all ${
                reportType === 'doctor_wise' ? 'bg-[#54D68C] text-[#062E1B]' : 'text-[#9A9C97] hover:text-white'
              }`}
            >
              Doctor Collections
            </button>
            <button
              onClick={() => setReportType('inventory_val')}
              className={`px-3.5 py-2 rounded-lg font-bold transition-all ${
                reportType === 'inventory_val' ? 'bg-[#54D68C] text-[#062E1B]' : 'text-[#9A9C97] hover:text-white'
              }`}
            >
              Inventory Valuation
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {reportType === 'day_end' && (
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-[#111310] border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#54D68C]"
            />
          )}
          <button
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Report</span>
          </button>
          <button
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] text-xs font-bold transition-colors shadow-md"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Report Canvas */}
      <div className="p-6 sm:p-8 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-xl text-white space-y-6">
        {/* Header */}
        <div className="text-center border-b border-white/10 pb-4">
          <h1 className="font-heading font-bold text-xl text-white uppercase tracking-wider">{settings.clinicName}</h1>
          <p className="text-xs text-[#9A9C97] mt-0.5">{settings.address} • GSTIN: {settings.gstin}</p>
          <div className="inline-block mt-2 px-3 py-1 rounded-full bg-[#54D68C]/15 border border-[#54D68C]/30 text-[#54D68C] text-xs font-bold uppercase tracking-wider">
            {reportType === 'day_end'
              ? `Day-End Performance Report (${selectedDate})`
              : reportType === 'doctor_wise'
              ? 'Doctor-Wise Revenue Report'
              : 'Pharmacy Inventory Valuation & Expiry Report'}
          </div>
        </div>

        {/* Day End Report View */}
        {reportType === 'day_end' && (
          <div className="space-y-6 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-black/40 border border-white/5 font-mono">
              <div>
                <span className="text-[#9A9C97] text-[11px] block font-sans">Total Bills</span>
                <strong className="text-white text-lg">{dayEndStats.billsCount}</strong>
              </div>
              <div>
                <span className="text-[#9A9C97] text-[11px] block font-sans">Total Revenue</span>
                <strong className="text-white text-lg">₹{dayEndStats.totalRev.toFixed(2)}</strong>
              </div>
              <div>
                <span className="text-[#9A9C97] text-[11px] block font-sans">Total Collected</span>
                <strong className="text-[#54D68C] text-lg">₹{dayEndStats.totalColl.toFixed(2)}</strong>
              </div>
              <div>
                <span className="text-[#9A9C97] text-[11px] block font-sans">Pending Due</span>
                <strong className="text-[#FFB871] text-lg">₹{dayEndStats.totalDue.toFixed(2)}</strong>
              </div>
              <div>
                <span className="text-[#9A9C97] text-[11px] block font-sans">Today Expenses</span>
                <strong className="text-red-400 text-lg">₹{dayEndStats.totalExp.toFixed(2)}</strong>
              </div>
              <div>
                <span className="text-[#9A9C97] text-[11px] block font-sans">Net Cash Flow</span>
                <strong className="text-white text-lg">₹{dayEndStats.netCash.toFixed(2)}</strong>
              </div>
            </div>

            <div>
              <h3 className="font-heading font-bold text-sm text-white mb-2">Bills Generated On {selectedDate}</h3>
              <div className="overflow-x-auto border border-white/[0.08] rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[#9A9C97] bg-white/[0.02]">
                      <th className="p-2.5">Bill #</th>
                      <th className="p-2.5">Patient</th>
                      <th className="p-2.5">Doctor</th>
                      <th className="p-2.5 text-right">Total (₹)</th>
                      <th className="p-2.5 text-right">Paid (₹)</th>
                      <th className="p-2.5 text-right">Due (₹)</th>
                      <th className="p-2.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {dayEndStats.dayBills.length === 0 ? (
                      <tr><td colSpan={7} className="text-center py-6 text-[#9A9C97]">No bills generated on this date.</td></tr>
                    ) : (
                      dayEndStats.dayBills.map((b) => (
                        <tr key={b.id}>
                          <td className="p-2.5 font-mono font-bold text-white">{b.billNumber}</td>
                          <td className="p-2.5">{b.patientName}</td>
                          <td className="p-2.5 text-[#9A9C97]">{b.doctorName}</td>
                          <td className="p-2.5 text-right font-mono font-bold text-white">₹{b.grandTotal.toFixed(2)}</td>
                          <td className="p-2.5 text-right font-mono text-[#54D68C]">₹{clinicNetPaid(b).toFixed(2)}</td>
                          <td className="p-2.5 text-right font-mono text-[#FFB871]">₹{clinicBalanceDue(b).toFixed(2)}</td>
                          <td className="p-2.5 text-center">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-white/5">
                              {b.paymentStatus}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Doctor-wise Report View */}
        {reportType === 'doctor_wise' && (
          <div className="overflow-x-auto border border-white/[0.08] rounded-xl text-xs">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-white/[0.08] text-[#9A9C97] bg-white/[0.02]">
                  <th className="p-3">Doctor</th>
                  <th className="p-3">Specialization</th>
                  <th className="p-3 text-right">Fee (₹)</th>
                  <th className="p-3 text-center">Share %</th>
                  <th className="p-3 text-right">Total Revenue (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {doctors.map((d) => (
                  <tr key={d.id}>
                    <td className="p-3 font-medium text-white">{d.name}</td>
                    <td className="p-3 text-[#9A9C97]">{d.specialization}</td>
                    <td className="p-3 text-right font-mono">₹{d.consultationFee}</td>
                    <td className="p-3 text-center font-mono text-[#FFB871]">{d.commissionPercentage}%</td>
                    <td className="p-3 text-right font-mono font-bold text-[#54D68C]">
                      ₹{(d.totalRevenueGenerated || 0).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Inventory Valuation View */}
        {reportType === 'inventory_val' && (
          <div className="overflow-x-auto border border-white/[0.08] rounded-xl text-xs">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-white/[0.08] text-[#9A9C97] bg-white/[0.02]">
                  <th className="p-3">Item / Medicine</th>
                  <th className="p-3">Batch & Expiry</th>
                  <th className="p-3 text-center">Stock</th>
                  <th className="p-3 text-right">Purchase Rate (₹)</th>
                  <th className="p-3 text-right">Selling MRP (₹)</th>
                  <th className="p-3 text-right">Valuation (Cost)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {inventory.map((inv) => (
                  <tr key={inv.id}>
                    <td className="p-3 font-medium text-white">{inv.name}</td>
                    <td className="p-3 text-[#9A9C97] font-mono">{inv.batchNumber} • Exp: {inv.expiryDate}</td>
                    <td className="p-3 text-center font-mono font-bold text-white">{inv.currentStock} {inv.unit}</td>
                    <td className="p-3 text-right font-mono text-[#9A9C97]">₹{inv.purchasePrice.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono text-white">₹{inv.sellingPrice.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono font-bold text-[#54D68C]">
                      ₹{(inv.currentStock * inv.purchasePrice).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
