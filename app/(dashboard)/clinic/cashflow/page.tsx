'use client';

import { useMemo } from 'react';
import { TrendingUp, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';
import { clinicDoctorPayouts, clinicFinance } from '@/lib/clinic/finance';
import { ClinicNav } from '@/components/clinic/ClinicNav';

export default function ClinicCashFlowPage() {
  const { bills, payments, purchaseBills, expenses, doctors } = useClinicStore();
  const cash = useMemo(() => clinicFinance(bills, payments, purchaseBills, expenses), [bills, payments, purchaseBills, expenses]);
  const doctorPayouts = useMemo(() => clinicDoctorPayouts(doctors, bills), [doctors, bills]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <ClinicNav />

      {/* Header & KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-[#171916] border border-[#54D68C]/30 shadow-md">
          <div className="flex items-center justify-between text-[#54D68C] mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">Total Cash Inflow</span>
            <ArrowUpRight className="w-4 h-4" />
          </div>
          <div className="font-mono text-2xl font-bold text-[#54D68C] flex items-center">
            ₹{cash.inflow.toFixed(2)}
          </div>
          <p className="text-[11px] text-[#9A9C97] mt-1">Patient collections after refunds</p>
        </div>

        <div className="p-5 rounded-2xl bg-[#171916] border border-red-500/30 shadow-md">
          <div className="flex items-center justify-between text-red-400 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">Total Cash Outflow</span>
            <ArrowDownRight className="w-4 h-4" />
          </div>
          <div className="font-mono text-2xl font-bold text-red-400 flex items-center">
            ₹{cash.outflow.toFixed(2)}
          </div>
          <p className="text-[11px] text-[#9A9C97] mt-1">Supplier payments and operating expenses</p>
        </div>

        <div className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-md">
          <div className="flex items-center justify-between text-white mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">Net Operating Surplus</span>
            <TrendingUp className="w-4 h-4 text-[#54D68C]" />
          </div>
          <div className="font-mono text-2xl font-bold text-white flex items-center">
            ₹{cash.netCash.toFixed(2)}
          </div>
          <p className="text-[11px] text-[#54D68C] mt-1">
            {cash.netCash >= 0 ? 'Cash surplus' : 'Cash deficit'}
          </p>
        </div>
      </div>

      {/* Doctor Performance & Share Table */}
      <div className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-lg">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-heading font-bold text-sm text-white">Doctor Revenue & Payout Analysis</h3>
            <p className="text-[11px] text-[#9A9C97]">Estimated shares on billed services after discounts and refunds, using current doctor rates</p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[#9A9C97] bg-white/[0.02]">
                <th className="py-3 px-3 font-semibold">Doctor Name</th>
                <th className="py-3 px-3 font-semibold">Specialization</th>
                <th className="py-3 px-3 font-semibold text-center">Consultations</th>
                <th className="py-3 px-3 font-semibold text-right">Service Revenue (₹)</th>
                <th className="py-3 px-3 font-semibold text-center">Doctor Share %</th>
                <th className="py-3 px-3 font-semibold text-right">Estimated Payout (₹)</th>
                <th className="py-3 px-3 font-semibold text-right">Clinic Share (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {doctorPayouts.map((doc) => (
                <tr key={doc.id} className="hover:bg-white/[0.02] transition-colors">
                  <td className="py-3 px-3 font-medium text-white">{doc.name}</td>
                  <td className="py-3 px-3 text-[#9A9C97]">{doc.specialization}</td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-white">{doc.consultations}</td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-white">
                    ₹{doc.revenue.toFixed(2)}
                  </td>
                  <td className="py-3 px-3 text-center font-mono text-[#FFB871]">{doc.sharePercent}%</td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-[#FFB871]">
                    ₹{doc.payable.toFixed(2)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-[#54D68C]">
                    ₹{doc.retained.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
