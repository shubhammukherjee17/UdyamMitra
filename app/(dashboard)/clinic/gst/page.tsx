'use client';

import { useMemo } from 'react';
import {
  FileSpreadsheet,
  Download,
  IndianRupee,
  ArrowUpRight,
  ArrowDownRight,
  Receipt,
  FileCheck,
  Building2,
  Calendar
} from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';
import { ClinicNav } from '@/components/clinic/ClinicNav';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';

export default function ClinicGstPage() {
  const { bills, purchaseBills, settings } = useClinicStore();

  // Outward tax (from patient billing)
  const outwardTax = useMemo(() => {
    let slab0 = 0;
    let slab5 = 0;
    let slab12 = 0;
    let slab18 = 0;
    let totalTax = 0;
    let totalTaxable = 0;
    let exemptHealthcareTotal = 0;

    bills
      .filter((b) => b.paymentStatus !== 'cancelled')
      .forEach((bill) => {
        bill.items.forEach((item) => {
          const rate = item.taxRate || 0;
          const taxAmt = item.taxAmount || 0;
          const totalAmt = item.totalAmount || 0;

          if (item.type === 'service' || rate === 0) {
            exemptHealthcareTotal += totalAmt;
            slab0 += totalAmt;
          } else {
            totalTaxable += Math.max(0, (item.unitPrice * item.quantity) - item.discount);
            if (rate === 5) slab5 += taxAmt;
            else if (rate === 12) slab12 += taxAmt;
            else if (rate === 18) slab18 += taxAmt;
          }
          totalTax += taxAmt;
        });
      });

    const cgst = Number((totalTax / 2).toFixed(2));
    const sgst = Number((totalTax / 2).toFixed(2));

    return { slab0, slab5, slab12, slab18, totalTax, totalTaxable, cgst, sgst, exemptHealthcareTotal };
  }, [bills]);

  // Inward tax (from supplier purchases)
  const inwardTax = useMemo(() => {
    let slab5 = 0;
    let slab12 = 0;
    let slab18 = 0;
    let totalTax = 0;
    let totalTaxable = 0;

    purchaseBills.forEach((p) => {
      totalTaxable += p.subtotal || 0;
      p.items.forEach((item) => {
        const rate = item.taxRate || 0;
        const taxAmt = item.taxAmount || 0;

        if (rate === 5) slab5 += taxAmt;
        else if (rate === 12) slab12 += taxAmt;
        else if (rate === 18) slab18 += taxAmt;

        totalTax += taxAmt;
      });
    });

    const cgst = Number((totalTax / 2).toFixed(2));
    const sgst = Number((totalTax / 2).toFixed(2));

    return { slab5, slab12, slab18, totalTax, totalTaxable, cgst, sgst };
  }, [purchaseBills]);

  const netGstLiability = Math.max(0, outwardTax.totalTax - inwardTax.totalTax);

  const handleExportCsv = () => {
    const rows = [
      ['UdyamMitra Healthcare GST Summary Report'],
      ['Clinic Name', settings.clinicName],
      ['GSTIN', settings.gstin || 'Unregistered'],
      ['Generated At', new Date().toISOString()],
      [],
      ['Metric', 'Amount (INR)'],
      ['Total Outward GST (Collected)', outwardTax.totalTax.toFixed(2)],
      ['Total Inward ITC (Claimable)', inwardTax.totalTax.toFixed(2)],
      ['Net GST Payable', netGstLiability.toFixed(2)],
      ['Exempt Healthcare Consultations (0% GST)', outwardTax.exemptHealthcareTotal.toFixed(2)],
      [],
      ['Outward 5% GST', outwardTax.slab5.toFixed(2)],
      ['Outward 12% GST', outwardTax.slab12.toFixed(2)],
      ['Outward 18% GST', outwardTax.slab18.toFixed(2)],
      ['Inward 5% ITC', inwardTax.slab5.toFixed(2)],
      ['Inward 12% ITC', inwardTax.slab12.toFixed(2)],
      ['Inward 18% ITC', inwardTax.slab18.toFixed(2)]
    ];

    const csvContent = 'data:text/csv;charset=utf-8,' + rows.map((e) => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `GST_Report_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <ClinicNav />

      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-md">
        <div>
          <h2 className="font-heading font-bold text-lg text-white">GST Preparation & Tax Audit</h2>
          <p className="text-xs text-[#9A9C97]">
            Clinic GSTIN: <strong className="text-white font-mono">{settings.gstin}</strong> • Healthcare Exempt & Taxable Slabs
          </p>
        </div>

        <button
          onClick={handleExportCsv}
          className="flex items-center gap-1.5 bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs px-4 py-2 rounded-full transition-all shadow-md cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Export GST Report (CSV)</span>
        </button>
      </div>

      {/* GST High Level KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-md">
          <div className="text-[11px] font-medium text-[#9A9C97] mb-1">Outward GST (Collected)</div>
          <div className="font-mono text-xl font-bold text-white flex items-center">
            <AnimatedNumber value={outwardTax.totalTax} prefix="₹" format="decimal" />
          </div>
          <div className="text-[10px] text-[#54D68C] mt-1">From patient medicine bills</div>
        </div>

        <div className="p-4 rounded-2xl bg-[#171916] border border-[#54D68C]/20 shadow-md">
          <div className="text-[11px] font-medium text-[#54D68C] mb-1">Inward ITC (Claimable)</div>
          <div className="font-mono text-xl font-bold text-[#54D68C] flex items-center">
            <AnimatedNumber value={inwardTax.totalTax} prefix="₹" format="decimal" />
          </div>
          <div className="text-[10px] text-[#9A9C97] mt-1">From medical distributor bills</div>
        </div>

        <div className="p-4 rounded-2xl bg-[#171916] border border-[#FF8A34]/20 shadow-md">
          <div className="text-[11px] font-medium text-[#FFB871] mb-1">Net GST Liability</div>
          <div className="font-mono text-xl font-bold text-[#FFB871] flex items-center">
            <AnimatedNumber value={netGstLiability} prefix="₹" format="decimal" />
          </div>
          <div className="text-[10px] text-[#9A9C97] mt-1">Outward GST - Inward ITC</div>
        </div>

        <div className="p-4 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-md">
          <div className="text-[11px] font-medium text-[#AEC6FF] mb-1">Exempt Healthcare Revenue</div>
          <div className="font-mono text-xl font-bold text-[#AEC6FF] flex items-center">
            <AnimatedNumber value={outwardTax.exemptHealthcareTotal} prefix="₹" format="decimal" />
          </div>
          <div className="text-[10px] text-[#9A9C97] mt-1">0% Clinical Consultations</div>
        </div>
      </div>

      {/* Tax Slabs Comparison Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Outward Tax Breakdown */}
        <div className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-lg space-y-4">
          <h3 className="font-heading font-bold text-sm text-white flex items-center gap-2">
            <ArrowUpRight className="w-4 h-4 text-[#54D68C]" />
            <span>Outward GST Schedule (Sales)</span>
          </h3>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between p-2.5 rounded-xl bg-black/30 border border-white/5">
              <span className="text-[#9A9C97]">Taxable Medicines & Consumables:</span>
              <strong className="font-mono text-white">₹{outwardTax.totalTaxable.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between p-2.5 rounded-xl bg-black/30 border border-white/5">
              <span className="text-[#9A9C97]">CGST (Central Tax):</span>
              <strong className="font-mono text-[#54D68C]">₹{outwardTax.cgst.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between p-2.5 rounded-xl bg-black/30 border border-white/5">
              <span className="text-[#9A9C97]">SGST (State Tax):</span>
              <strong className="font-mono text-[#54D68C]">₹{outwardTax.sgst.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between p-2.5 rounded-xl bg-black/30 border border-white/5 font-bold">
              <span className="text-white">Total Outward Tax Collected:</span>
              <span className="font-mono text-[#54D68C]">₹{outwardTax.totalTax.toFixed(2)}</span>
            </div>
          </div>
        </div>

        {/* Inward ITC Breakdown */}
        <div className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-lg space-y-4">
          <h3 className="font-heading font-bold text-sm text-white flex items-center gap-2">
            <ArrowDownRight className="w-4 h-4 text-[#AEC6FF]" />
            <span>Inward GST / Input Tax Credit (Purchases)</span>
          </h3>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between p-2.5 rounded-xl bg-black/30 border border-white/5">
              <span className="text-[#9A9C97]">Eligible Purchase Invoices:</span>
              <strong className="font-mono text-white">₹{inwardTax.totalTaxable.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between p-2.5 rounded-xl bg-black/30 border border-white/5">
              <span className="text-[#9A9C97]">Input CGST:</span>
              <strong className="font-mono text-[#AEC6FF]">₹{inwardTax.cgst.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between p-2.5 rounded-xl bg-black/30 border border-white/5">
              <span className="text-[#9A9C97]">Input SGST:</span>
              <strong className="font-mono text-[#AEC6FF]">₹{inwardTax.sgst.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between p-2.5 rounded-xl bg-black/30 border border-white/5 font-bold">
              <span className="text-white">Total Eligible ITC:</span>
              <span className="font-mono text-[#AEC6FF]">₹{inwardTax.totalTax.toFixed(2)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
