'use client';

import { useMemo } from 'react';
import {
  TrendingUp,
  ArrowUpRight,
  ArrowDownRight,
  IndianRupee,
  Calendar,
  Stethoscope,
  Activity,
  Receipt,
  PieChart as PieIcon
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend
} from 'recharts';
import { useClinicStore } from '@/store/useClinicStore';
import { clinicNetPaid } from '@/lib/clinic/settlement';
import { ClinicNav } from '@/components/clinic/ClinicNav';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';

export default function ClinicCashFlowPage() {
  const { bills, purchaseBills, expenses, doctors } = useClinicStore();

  // Cash Inflow: Collections from patient bills
  const totalInflow = useMemo(() => {
    return bills
      .filter((b) => b.paymentStatus !== 'cancelled')
      .reduce((sum, b) => sum + clinicNetPaid(b), 0);
  }, [bills]);

  // Cash Outflow: Inventory Purchases + Operational Expenses
  const totalPurchaseOutflow = useMemo(() => {
    return purchaseBills.reduce((sum, p) => sum + p.amountPaid, 0);
  }, [purchaseBills]);

  const totalDirectExpenses = useMemo(() => {
    return expenses.reduce((sum, e) => sum + e.amount, 0);
  }, [expenses]);

  const totalOutflow = totalPurchaseOutflow + totalDirectExpenses;
  const operatingSurplus = totalInflow - totalOutflow;

  // Monthly timeline comparison data
  const monthlyFlowData = useMemo(() => {
    return [
      {
        month: 'Current Period',
        Inflow: totalInflow,
        Outflow: totalOutflow,
        Surplus: operatingSurplus
      }
    ];
  }, [totalInflow, totalOutflow, operatingSurplus]);

  // Doctor payouts breakdown
  const doctorPayouts = useMemo(() => {
    return doctors.map((doc) => {
      // Find all consultation line items for this doctor
      let grossConsultationRevenue = 0;
      let consultCount = 0;

      bills
        .filter((b) => b.paymentStatus !== 'cancelled' && b.doctorId === doc.id)
        .forEach((b) => {
          b.items.forEach((item) => {
            if (item.type === 'service') {
              grossConsultationRevenue += item.totalAmount;
              consultCount += item.quantity;
            }
          });
        });

      const doctorSharePercent = doc.commissionPercentage || 0;
      const payableAmount = Number(((grossConsultationRevenue * doctorSharePercent) / 100).toFixed(2));
      const clinicRetained = Number((grossConsultationRevenue - payableAmount).toFixed(2));

      return {
        id: doc.id,
        name: doc.name,
        specialization: doc.specialization,
        consultCount,
        grossRevenue: grossConsultationRevenue,
        sharePercent: doctorSharePercent,
        payableAmount,
        clinicRetained
      };
    });
  }, [doctors, bills]);

  // Composition of inflow vs outflow
  const distributionData = useMemo(() => {
    return [
      { name: 'Patient Inflow', value: totalInflow, color: '#54D68C' },
      { name: 'Purchases & Exp', value: totalOutflow, color: '#FF8A34' }
    ];
  }, [totalInflow, totalOutflow]);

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
            <AnimatedNumber value={totalInflow} prefix="₹" format="decimal" />
          </div>
          <p className="text-[11px] text-[#9A9C97] mt-1">Patient bills, tests & pharmacy receipts</p>
        </div>

        <div className="p-5 rounded-2xl bg-[#171916] border border-red-500/30 shadow-md">
          <div className="flex items-center justify-between text-red-400 mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">Total Cash Outflow</span>
            <ArrowDownRight className="w-4 h-4" />
          </div>
          <div className="font-mono text-2xl font-bold text-red-400 flex items-center">
            <AnimatedNumber value={totalOutflow} prefix="₹" format="decimal" />
          </div>
          <p className="text-[11px] text-[#9A9C97] mt-1">Supplier bills, rent, salaries & maintenance</p>
        </div>

        <div className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-md">
          <div className="flex items-center justify-between text-white mb-1">
            <span className="text-xs font-semibold uppercase tracking-wider">Net Operating Surplus</span>
            <TrendingUp className="w-4 h-4 text-[#54D68C]" />
          </div>
          <div className="font-mono text-2xl font-bold text-white flex items-center">
            <AnimatedNumber value={operatingSurplus} prefix="₹" format="decimal" />
          </div>
          <p className="text-[11px] text-[#54D68C] mt-1">
            {operatingSurplus >= 0 ? '✓ Profitable Clinic Operations' : '⚠ Cash Deficit Warning'}
          </p>
        </div>
      </div>

      {/* Doctor Performance & Share Table */}
      <div className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-lg">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-heading font-bold text-sm text-white">Doctor Revenue & Payout Analysis</h3>
            <p className="text-[11px] text-[#9A9C97]">Consultation collections and doctor commission settlement calculation</p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[#9A9C97] bg-white/[0.02]">
                <th className="py-3 px-3 font-semibold">Doctor Name</th>
                <th className="py-3 px-3 font-semibold">Specialization</th>
                <th className="py-3 px-3 font-semibold text-center">Consultations</th>
                <th className="py-3 px-3 font-semibold text-right">Gross Revenue (₹)</th>
                <th className="py-3 px-3 font-semibold text-center">Doctor Share %</th>
                <th className="py-3 px-3 font-semibold text-right">Payable to Doctor (₹)</th>
                <th className="py-3 px-3 font-semibold text-right">Clinic Retained (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {doctorPayouts.map((doc) => (
                <tr key={doc.id} className="hover:bg-white/[0.02] transition-colors">
                  <td className="py-3 px-3 font-medium text-white">{doc.name}</td>
                  <td className="py-3 px-3 text-[#9A9C97]">{doc.specialization}</td>
                  <td className="py-3 px-3 text-center font-mono font-bold text-white">{doc.consultCount}</td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-white">
                    ₹{doc.grossRevenue.toFixed(2)}
                  </td>
                  <td className="py-3 px-3 text-center font-mono text-[#FFB871]">{doc.sharePercent}%</td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-[#FFB871]">
                    ₹{doc.payableAmount.toFixed(2)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-[#54D68C]">
                    ₹{doc.clinicRetained.toFixed(2)}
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
