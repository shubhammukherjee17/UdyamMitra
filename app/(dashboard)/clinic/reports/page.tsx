'use client';

import { useState, useMemo } from 'react';
import { Printer, Download } from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';
import { clinicBalanceDue, clinicNetPaid } from '@/lib/clinic/settlement';
import { clinicDate, clinicDoctorPayouts, clinicExpiry, clinicFinance } from '@/lib/clinic/finance';
import { downloadClinicCsv } from '@/lib/export/clinicCsv';
import { ClinicNav } from '@/components/clinic/ClinicNav';

export default function ClinicReportsPage() {
  const { bills, payments, purchaseBills, expenses, inventory, doctors, settings } = useClinicStore();
  const [reportType, setReportType] = useState<'day_end' | 'doctor_wise' | 'inventory_val'>('day_end');
  const today = clinicDate(new Date());
  const [selectedDate, setSelectedDate] = useState(today);
  const day = useMemo(() => clinicFinance(bills, payments, purchaseBills, expenses, selectedDate),
    [bills, payments, purchaseBills, expenses, selectedDate]);
  const doctorRows = useMemo(() => clinicDoctorPayouts(doctors, bills), [doctors, bills]);
  const metrics = [
    { label: 'Total Bills', value: day.postedBills.length, count: true },
    { label: 'Billed Revenue', value: day.revenue },
    { label: 'Collections', value: day.collections },
    { label: 'Refunds', value: day.refunds },
    { label: 'Current Due on These Bills', value: day.due },
    { label: 'Supplier Payments', value: day.purchaseOutflow },
    { label: 'Operating Expenses', value: day.expenseOutflow },
    { label: 'Net Cash Flow', value: day.netCash },
  ];

  function handleExportCsv() {
    const rows: (number | string)[][] = [['Clinic', settings.clinicName]];
    if (reportType === 'day_end') {
      rows.push(['Day-End Clinic Summary', selectedDate], [], ['Metric', 'Value'],
        ...metrics.map(({ label, value }) => [label, value]),
        [], ['Bill #', 'Patient', 'Doctor', 'Total', 'Paid to Date', 'Current Due', 'Status'],
        ...day.postedBills.map(bill => [
          bill.billNumber, bill.patientName, bill.doctorName || 'Clinic General', bill.grandTotal,
          clinicNetPaid(bill), clinicBalanceDue(bill), bill.paymentStatus,
        ]));
    } else if (reportType === 'doctor_wise') {
      rows.push(['Doctor Revenue & Estimated Payouts', today], [],
        ['Doctor', 'Specialization', 'Consultations', 'Share (%)', 'Service Revenue', 'Estimated Payout', 'Clinic Share'],
        ...doctorRows.map(doctor => [
          doctor.name, doctor.specialization, doctor.consultations, doctor.sharePercent, doctor.revenue, doctor.payable, doctor.retained,
        ]));
    } else {
      rows.push(['Inventory Valuation', today], [],
        ['Item', 'Batch', 'Expiry', 'Expiry status', 'Quantity', 'Unit', 'Purchase Rate', 'Selling Rate', 'Valuation'],
        ...inventory.map(item => [
          item.name, item.batchNumber ?? '', item.expiryDate ?? '', clinicExpiry(item.expiryDate, today),
          item.currentStock, item.unit, item.purchasePrice, item.sellingPrice,
          Number((item.currentStock * item.purchasePrice).toFixed(2)),
        ]));
    }
    downloadClinicCsv(`Clinic_Report_${reportType}_${reportType === 'day_end' ? selectedDate : today}.csv`, rows);
  }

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
              Doctor Revenue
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
              aria-label="Clinic report date"
              type="date"
              value={selectedDate}
              onChange={(e) => { if (e.target.value) setSelectedDate(e.target.value); }}
              className="bg-[#111310] border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#54D68C]"
            />
          )}
          <button
            onClick={() => window.print()}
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
              {metrics.map(({ label, value, count }) => (
                <div key={label}>
                  <span className="text-[#9A9C97] text-[11px] block font-sans">{label}</span>
                  <strong className="text-white text-lg">{count ? value : `₹${value.toFixed(2)}`}</strong>
                </div>
              ))}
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
                      <th className="p-2.5 text-right">Paid to Date (₹)</th>
                      <th className="p-2.5 text-right">Current Due (₹)</th>
                      <th className="p-2.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {day.postedBills.length === 0 ? (
                      <tr><td colSpan={7} className="text-center py-6 text-[#9A9C97]">No bills generated on this date.</td></tr>
                    ) : (
                      day.postedBills.map((b) => (
                        <tr key={b.id}>
                          <td className="p-2.5 font-mono font-bold text-white">{b.billNumber}</td>
                          <td className="p-2.5">{b.patientName}</td>
                          <td className="p-2.5 text-[#9A9C97]">{b.doctorName || 'Clinic General'}</td>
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
            <p className="px-3 pt-3 text-[#9A9C97]">Estimates use billed services after discounts and refunds, at current doctor rates.</p>
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-white/[0.08] text-[#9A9C97] bg-white/[0.02]">
                  <th className="p-3">Doctor</th>
                  <th className="p-3">Specialization</th>
                  <th className="p-3 text-right">Consultations</th>
                  <th className="p-3 text-center">Share %</th>
                  <th className="p-3 text-right">Service Revenue (₹)</th>
                  <th className="p-3 text-right">Estimated Payout (₹)</th>
                  <th className="p-3 text-right">Clinic Share (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {doctorRows.map((d) => (
                  <tr key={d.id}>
                    <td className="p-3 font-medium text-white">{d.name}</td>
                    <td className="p-3 text-[#9A9C97]">{d.specialization}</td>
                    <td className="p-3 text-right font-mono">{d.consultations}</td>
                    <td className="p-3 text-center font-mono text-[#FFB871]">{d.sharePercent}%</td>
                    <td className="p-3 text-right font-mono font-bold text-[#54D68C]">
                      ₹{d.revenue.toFixed(2)}
                    </td>
                    <td className="p-3 text-right font-mono">₹{d.payable.toFixed(2)}</td>
                    <td className="p-3 text-right font-mono">₹{d.retained.toFixed(2)}</td>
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
                    <td className="p-3 text-[#9A9C97] font-mono">{inv.batchNumber} · {inv.expiryDate || "—"} · {clinicExpiry(inv.expiryDate, today)}</td>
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
