'use client';

import { useState, useMemo } from 'react';
import {
  Receipt,
  IndianRupee,
  ClockAlert,
  AlertTriangle,
  Calendar,
  Plus,
  ArrowUpRight,
  ArrowDownRight,
  Printer,
  ChevronRight,
  TrendingUp,
  Package,
  Activity,
  UserPlus,
  Truck,
  CheckCircle2,
  FileText,
  Stethoscope,
  Sparkles,
  ArrowRight,
  Settings,
  CreditCard
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip
} from 'recharts';
import { useClinicStore } from '@/store/useClinicStore';
import { ClinicNav } from '@/components/clinic/ClinicNav';
import { CreateBillModal } from '@/components/clinic/CreateBillModal';
import { BillReceiptModal } from '@/components/clinic/BillReceiptModal';
import { CollectPaymentModal } from '@/components/clinic/CollectPaymentModal';
import { RecordExpenseModal } from '@/components/clinic/RecordExpenseModal';
import { AddPatientModal } from '@/components/clinic/AddPatientModal';
import { PurchaseBillModal } from '@/components/clinic/PurchaseBillModal';
import { ClinicBill } from '@/types/clinic';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import Link from 'next/link';
import { usePermission } from '@/hooks/useAuth';
import { clinicBalanceDue, clinicNetPaid, clinicNetTotal, clinicPaymentValue } from '@/lib/clinic/settlement';

export default function ClinicDashboardPage() {
  const { bills, expenses, inventory, payments, doctors, services, settings } = useClinicStore();
  const canEdit = usePermission('clinic', 'edit');

  const [isNewBillOpen, setIsNewBillOpen] = useState(false);
  const [isExpenseOpen, setIsExpenseOpen] = useState(false);
  const [isAddPatientOpen, setIsAddPatientOpen] = useState(false);
  const [isPurchaseOpen, setIsPurchaseOpen] = useState(false);
  const [selectedReceiptBill, setSelectedReceiptBill] = useState<ClinicBill | null>(null);
  const [selectedPaymentBill, setSelectedPaymentBill] = useState<ClinicBill | null>(null);

  // Today's Key Metrics
  const todayStr = new Date().toISOString().split('T')[0];

  const todayBills = useMemo(() => {
    return bills.filter((b) => b.date.startsWith(todayStr));
  }, [bills, todayStr]);

  const todayRevenue = useMemo(() => {
    return todayBills.reduce((sum, b) => sum + clinicNetTotal(b), 0);
  }, [todayBills]);

  const todayCollections = useMemo(() => {
    return payments
      .filter((p) => p.paymentDate.startsWith(todayStr))
      .reduce((sum, p) => sum + clinicPaymentValue(p), 0);
  }, [payments, todayStr]);

  const todayExpenses = useMemo(() => {
    return expenses
      .filter((e) => e.date.startsWith(todayStr))
      .reduce((sum, e) => sum + e.amount, 0);
  }, [expenses, todayStr]);

  const todayPendingPayments = useMemo(() => {
    return todayBills.reduce((sum, b) => sum + clinicBalanceDue(b), 0);
  }, [todayBills]);

  const netTodayCollection = todayCollections - todayExpenses;

  // Cash Flow Breakdown by Payment Mode
  const cashFlowByMethod = useMemo(() => {
    const methods = { Cash: 0, UPI: 0, Card: 0, Bank: 0 };
    payments.forEach((p) => {
      const movement = clinicPaymentValue(p);
      if (p.paymentMethod === 'Cash') methods.Cash += movement;
      else if (p.paymentMethod === 'UPI') methods.UPI += movement;
      else if (p.paymentMethod === 'Credit Card' || p.paymentMethod === 'Debit Card') methods.Card += movement;
      else methods.Bank += movement;
    });
    return [
      { name: 'UPI / QR', value: methods.UPI, color: '#54D68C' },
      { name: 'Cash', value: methods.Cash, color: '#FFB871' },
      { name: 'Cards', value: methods.Card, color: '#AEC6FF' },
      { name: 'Bank Transfer', value: methods.Bank, color: '#9A9C97' }
    ].filter(item => item.value > 0);
  }, [payments]);

  // Revenue Breakdown by Service Category
  const revenueByCategory = useMemo(() => {
    const cats: Record<string, number> = {
      Consultation: 0,
      Diagnostics: 0,
      Pharmacy: 0,
      Procedures: 0,
      Nursing: 0,
      Other: 0
    };

    bills.forEach((b) => {
      if (b.paymentStatus === 'cancelled') return;
      b.items.forEach((item) => {
        if (item.type === 'medicine') {
          cats.Pharmacy += item.totalAmount;
        } else if (item.name.toLowerCase().includes('consultation')) {
          cats.Consultation += item.totalAmount;
        } else if (
          item.name.toLowerCase().includes('cbc') ||
          item.name.toLowerCase().includes('blood') ||
          item.name.toLowerCase().includes('ecg') ||
          item.name.toLowerCase().includes('test')
        ) {
          cats.Diagnostics += item.totalAmount;
        } else if (item.name.toLowerCase().includes('dressing') || item.name.toLowerCase().includes('suture')) {
          cats.Procedures += item.totalAmount;
        } else if (item.name.toLowerCase().includes('drip') || item.name.toLowerCase().includes('injection')) {
          cats.Nursing += item.totalAmount;
        } else {
          cats.Other += item.totalAmount;
        }
      });
    });

    return Object.entries(cats)
      .map(([name, total]) => ({ name, total }))
      .filter((item) => item.total > 0);
  }, [bills]);

  // Low Stock & Expiry Alerts
  const lowStockItems = useMemo(() => {
    return inventory.filter((item) => item.currentStock <= item.reorderLevel);
  }, [inventory]);

  const expiringSoonItems = useMemo(() => {
    const today = new Date();
    const sixtyDaysLater = new Date(today.getTime() + 60 * 86400000);
    return inventory.filter((item) => {
      const exp = new Date(item.expiryDate);
      return exp <= sixtyDaysLater;
    });
  }, [inventory]);

  const isClinicFresh = bills.length === 0;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Sub Navigation */}
      <ClinicNav onOpenNewBill={() => setIsNewBillOpen(true)} />

      {/* Quick Action Shortcuts Banner */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          onClick={() => setIsNewBillOpen(true)}
          className="relative overflow-hidden flex items-center gap-3.5 p-3.5 rounded-2xl bg-gradient-to-br from-[#54D68C]/15 via-[#54D68C]/5 to-transparent hover:from-[#54D68C]/25 hover:via-[#54D68C]/10 border border-[#54D68C]/30 text-[#54D68C] transition-all text-left shadow-[0_4px_20px_rgba(84,214,140,0.1)] group active:scale-[0.99]"
        >
          <div className="w-10 h-10 rounded-xl bg-[#54D68C]/20 border border-[#54D68C]/40 flex items-center justify-center font-bold group-hover:scale-105 transition-transform shrink-0 shadow-sm">
            <Plus className="w-5 h-5 text-[#54D68C]" />
          </div>
          <div>
            <div className="font-heading font-bold text-xs text-white group-hover:text-[#54D68C] transition-colors">New Patient Bill</div>
            <span className="text-[10px] text-[#9A9C97] font-mono">Instant F2 Billing</span>
          </div>
        </button>

        <button
          onClick={() => setIsAddPatientOpen(true)}
          className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-[#141714]/80 hover:bg-white/[0.04] border border-white/[0.08] hover:border-white/15 text-white transition-all text-left group active:scale-[0.99]"
        >
          <div className="w-10 h-10 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center group-hover:scale-105 transition-transform shrink-0">
            <UserPlus className="w-4 h-4 text-[#AEC6FF]" />
          </div>
          <div>
            <div className="font-heading font-bold text-xs text-white">Add Patient</div>
            <span className="text-[10px] text-[#9A9C97]">New UHID Profile</span>
          </div>
        </button>

        <button
          disabled={!canEdit}
          onClick={() => setIsPurchaseOpen(true)}
          className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-[#141714]/80 hover:bg-white/[0.04] border border-white/[0.08] hover:border-white/15 text-white transition-all text-left group active:scale-[0.99]"
        >
          <div className="w-10 h-10 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center group-hover:scale-105 transition-transform shrink-0">
            <Truck className="w-4 h-4 text-[#FFB871]" />
          </div>
          <div>
            <div className="font-heading font-bold text-xs text-white">Stock Restock</div>
            <span className="text-[10px] text-[#9A9C97]">Supplier Invoices</span>
          </div>
        </button>

        <button
          disabled={!canEdit}
          onClick={() => setIsExpenseOpen(true)}
          className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-[#141714]/80 hover:bg-white/[0.04] border border-white/[0.08] hover:border-white/15 text-white transition-all text-left group active:scale-[0.99]"
        >
          <div className="w-10 h-10 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center group-hover:scale-105 transition-transform shrink-0">
            <IndianRupee className="w-4 h-4 text-red-300" />
          </div>
          <div>
            <div className="font-heading font-bold text-xs text-white">Record Expense</div>
            <span className="text-[10px] text-[#9A9C97]">Rent, Bio-waste, Utilities</span>
          </div>
        </button>
      </div>

      {/* Today's Financial Summary Card Grid */}
      <div>
        <div className="flex items-center justify-between mb-3 px-1">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#9A9C97] flex items-center gap-1.5 font-mono">
            <Calendar className="w-3.5 h-3.5 text-[#54D68C]" />
            <span>Today&apos;s Financial Pulse</span>
          </h2>
          <span className="text-[11px] text-[#7D807B] font-mono">
            {new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
          {/* Today's Revenue */}
          <div className="p-4 rounded-2xl bg-[#141714]/90 backdrop-blur-md border border-white/[0.08] shadow-sm hover:border-white/15 transition-colors">
            <div className="text-[11px] font-medium text-[#9A9C97] mb-1">Today&apos;s Billed</div>
            <div className="font-mono text-2xl font-bold text-white tracking-tight flex items-center">
              <AnimatedNumber value={todayRevenue} prefix="₹" format="decimal" />
            </div>
            <div className="text-[10px] text-[#54D68C] mt-2 flex items-center gap-1 font-medium">
              <Receipt className="w-3 h-3" />
              <span>
                <AnimatedNumber value={todayBills.length} format="integer" /> bills generated
              </span>
            </div>
          </div>

          {/* Today's Collections */}
          <div className="p-4 rounded-2xl bg-[#141714]/90 backdrop-blur-md border border-[#54D68C]/25 shadow-[0_4px_20px_rgba(84,214,140,0.05)] hover:border-[#54D68C]/40 transition-colors">
            <div className="text-[11px] font-medium text-[#54D68C] mb-1">Collections Received</div>
            <div className="font-mono text-2xl font-bold text-[#54D68C] tracking-tight flex items-center">
              <AnimatedNumber value={todayCollections} prefix="₹" format="decimal" />
            </div>
            <div className="text-[10px] text-[#9A9C97] mt-2 flex items-center gap-1">
              <ArrowUpRight className="w-3 h-3 text-[#54D68C]" />
              <span>UPI, Cash & Cards</span>
            </div>
          </div>

          {/* Pending Due Today */}
          <div className="p-4 rounded-2xl bg-[#141714]/90 backdrop-blur-md border border-white/[0.08] shadow-sm hover:border-white/15 transition-colors">
            <div className="text-[11px] font-medium text-[#9A9C97] mb-1">Pending Due Today</div>
            <div className="font-mono text-2xl font-bold text-[#FFB871] tracking-tight flex items-center">
              <AnimatedNumber value={todayPendingPayments} prefix="₹" format="decimal" />
            </div>
            <div className="text-[10px] text-[#FFB871] mt-2 flex items-center gap-1">
              <ClockAlert className="w-3 h-3" />
              <span>Unsettled balances</span>
            </div>
          </div>

          {/* Today's Expenses */}
          <div className="p-4 rounded-2xl bg-[#141714]/90 backdrop-blur-md border border-white/[0.08] shadow-sm hover:border-white/15 transition-colors">
            <div className="text-[11px] font-medium text-[#9A9C97] mb-1">Today&apos;s Expenses</div>
            <div className="font-mono text-2xl font-bold text-red-400 tracking-tight flex items-center">
              <AnimatedNumber value={todayExpenses} prefix="₹" format="decimal" />
            </div>
            <div className="text-[10px] text-red-400 mt-2 flex items-center gap-1">
              <ArrowDownRight className="w-3 h-3" />
              <span>Supplies & overhead</span>
            </div>
          </div>

          {/* Net Cash Flow */}
          <div className="p-4 rounded-2xl bg-[#141714]/90 backdrop-blur-md border border-white/[0.08] shadow-sm col-span-2 md:col-span-1 hover:border-white/15 transition-colors">
            <div className="text-[11px] font-medium text-[#9A9C97] mb-1">Net Cash Flow</div>
            <div className="font-mono text-2xl font-bold text-white tracking-tight flex items-center">
              <AnimatedNumber value={netTodayCollection} prefix="₹" format="decimal" />
            </div>
            <div className="text-[10px] text-[#7D807B] mt-2 flex items-center gap-1">
              <span>(Collections − Costs)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Fresh Workspace Getting Started Launchpad (when no bills exist) */}
      {isClinicFresh ? (
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#171A16] via-[#111411] to-[#0D0F0D] border border-white/[0.08] p-6 sm:p-8 shadow-xl">
          <div className="absolute top-0 right-0 w-80 h-80 bg-[#54D68C]/10 rounded-full blur-3xl pointer-events-none" />
          
          <div className="relative z-10 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#54D68C]/10 border border-[#54D68C]/20 text-[#54D68C] text-xs font-semibold mb-4">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Workspace Ready for Practice</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-heading font-bold text-white tracking-tight">
              Get Started with Your Clinic Financial System
            </h2>
            <p className="text-xs sm:text-sm text-[#9A9C97] mt-1.5 leading-relaxed">
              Complete these fast setup steps to start generating GST-compliant patient bills, managing doctor consultation payouts, and tracking medicine stocks.
            </p>
          </div>

          {/* 4 Launchpad Step Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
            <Link
              href="/clinic/settings"
              className="p-4 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] hover:border-[#54D68C]/30 transition-all group flex flex-col justify-between"
            >
              <div>
                <div className="w-9 h-9 rounded-xl bg-[#54D68C]/10 text-[#54D68C] flex items-center justify-center font-bold text-xs mb-3 group-hover:scale-105 transition-transform">
                  1
                </div>
                <h3 className="font-heading font-bold text-sm text-white group-hover:text-[#54D68C] transition-colors">
                  Clinic Info & UPI QR
                </h3>
                <p className="text-[11px] text-[#9A9C97] mt-1">
                  Branding, Doctor In-Charge, GSTIN & UPI payment details
                </p>
              </div>
              <div className="flex items-center gap-1 text-[11px] font-semibold text-[#54D68C] mt-4">
                <span>Configure Settings</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>

            <Link
              href="/clinic/doctors"
              className="p-4 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] hover:border-[#54D68C]/30 transition-all group flex flex-col justify-between"
            >
              <div>
                <div className="w-9 h-9 rounded-xl bg-[#AEC6FF]/10 text-[#AEC6FF] flex items-center justify-center font-bold text-xs mb-3 group-hover:scale-105 transition-transform">
                  2
                </div>
                <h3 className="font-heading font-bold text-sm text-white group-hover:text-[#AEC6FF] transition-colors">
                  Doctors & Tariffs
                </h3>
                <p className="text-[11px] text-[#9A9C97] mt-1">
                  Add consulting doctors, tariffs, and revenue commission %
                </p>
              </div>
              <div className="flex items-center gap-1 text-[11px] font-semibold text-[#AEC6FF] mt-4">
                <span>Add Doctors</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>

            <Link
              href="/clinic/inventory"
              className="p-4 rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] hover:border-[#54D68C]/30 transition-all group flex flex-col justify-between"
            >
              <div>
                <div className="w-9 h-9 rounded-xl bg-[#FFB871]/10 text-[#FFB871] flex items-center justify-center font-bold text-xs mb-3 group-hover:scale-105 transition-transform">
                  3
                </div>
                <h3 className="font-heading font-bold text-sm text-white group-hover:text-[#FFB871] transition-colors">
                  Pharmacy Inventory
                </h3>
                <p className="text-[11px] text-[#9A9C97] mt-1">
                  Stock medicines, batch numbers, and expiry alerts
                </p>
              </div>
              <div className="flex items-center gap-1 text-[11px] font-semibold text-[#FFB871] mt-4">
                <span>Stock Medicines</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>

            <button
              onClick={() => setIsNewBillOpen(true)}
              className="p-4 rounded-2xl bg-gradient-to-br from-[#54D68C]/20 to-[#54D68C]/5 hover:from-[#54D68C]/30 hover:to-[#54D68C]/10 border border-[#54D68C]/30 transition-all group flex flex-col justify-between text-left active:scale-[0.99]"
            >
              <div>
                <div className="w-9 h-9 rounded-xl bg-[#54D68C] text-[#062E1B] flex items-center justify-center font-bold text-xs mb-3 group-hover:scale-105 transition-transform shadow-md">
                  4
                </div>
                <h3 className="font-heading font-bold text-sm text-white group-hover:text-[#54D68C] transition-colors">
                  Create First Bill
                </h3>
                <p className="text-[11px] text-[#9A9C97] mt-1">
                  OP/IP invoicing, instant UPI receipt & auto stock deduction
                </p>
              </div>
              <div className="flex items-center gap-1 text-[11px] font-bold text-[#54D68C] mt-4">
                <span>Launch Billing (F2)</span>
                <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
              </div>
            </button>
          </div>
        </div>
      ) : (
        /* Row 2: Live Charts & Breakdown (Rendered when bills exist) */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Revenue by Category Bar Chart */}
          <div className="lg:col-span-2 p-5 rounded-2xl bg-[#141714]/90 backdrop-blur-md border border-white/[0.08] shadow-lg">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-heading font-bold text-sm text-white">Revenue by Service & Department</h3>
                <p className="text-[11px] text-[#9A9C97]">Consultations, Diagnostics, Pharmacy and Procedures</p>
              </div>
              <Link
                href="/clinic/cashflow"
                className="text-xs font-semibold text-[#54D68C] hover:underline flex items-center gap-1"
              >
                <span>Full Analytics</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="h-56 w-full">
              {revenueByCategory.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={revenueByCategory} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <XAxis dataKey="name" stroke="#75777F" fontSize={11} tickLine={false} />
                    <YAxis stroke="#75777F" fontSize={11} tickLine={false} tickFormatter={(v) => `₹${v}`} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#141613', borderColor: 'rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', fontSize: '12px' }}
                      formatter={(value) => [`₹${Number(value).toFixed(2)}`, 'Revenue']}
                    />
                    <Bar dataKey="total" fill="#54D68C" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-[#7D807B]">
                  No department revenue data recorded yet.
                </div>
              )}
            </div>
          </div>

          {/* Cash Flow Distribution */}
          <div className="p-5 rounded-2xl bg-[#141714]/90 backdrop-blur-md border border-white/[0.08] shadow-lg flex flex-col justify-between">
            <div>
              <h3 className="font-heading font-bold text-sm text-white mb-1">Payment Method Split</h3>
              <p className="text-[11px] text-[#9A9C97] mb-3">Live collection breakdown across channels</p>

              <div className="h-40 w-full">
                {cashFlowByMethod.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={cashFlowByMethod}
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={65}
                        paddingAngle={4}
                        dataKey="value"
                      >
                        {cashFlowByMethod.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{ backgroundColor: '#141613', borderColor: 'rgba(255,255,255,0.1)', borderRadius: '8px', color: '#fff', fontSize: '11px' }}
                        formatter={(value) => [`₹${Number(value).toFixed(2)}`, 'Received']}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-[#7D807B]">
                    No payments collected yet.
                  </div>
                )}
              </div>
            </div>

            {cashFlowByMethod.length > 0 && (
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/5 text-[11px]">
                {cashFlowByMethod.map((item) => (
                  <div key={item.name} className="flex items-center gap-1.5">
                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
                    <span className="text-[#9A9C97] text-[10px]">{item.name}:</span>
                    <span className="font-mono text-white font-semibold text-[11px]">₹{item.value.toFixed(0)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Row 3: Alerts Radar (Low Stock & Expiry Warnings) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Low Stock Alert */}
        <div className="p-4 rounded-2xl bg-[#141714]/90 backdrop-blur-md border border-white/[0.08] shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#FFB871] uppercase tracking-wider font-mono">
              <AlertTriangle className="w-4 h-4" />
              <span>Low Stock Alerts ({lowStockItems.length})</span>
            </div>
            <Link href="/clinic/inventory" className="text-[11px] text-[#54D68C] hover:underline font-medium">
              Manage Pharmacy
            </Link>
          </div>

          {lowStockItems.length === 0 ? (
            <div className="text-xs text-[#7D807B] py-4 text-center">All inventory stock levels optimal</div>
          ) : (
            <div className="space-y-2">
              {lowStockItems.slice(0, 3).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-black/30 border border-white/5 text-xs"
                >
                  <div>
                    <div className="font-medium text-white">{item.name}</div>
                    <span className="text-[10px] text-[#9A9C97]">SKU: {item.sku} • Reorder: {item.reorderLevel} {item.unit}</span>
                  </div>
                  <div className="text-right">
                    <span className="px-2 py-0.5 rounded-lg bg-[#FFB871]/15 text-[#FFB871] font-mono font-bold text-xs">
                      {item.currentStock} {item.unit} left
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Expiring Soon Alert */}
        <div className="p-4 rounded-2xl bg-[#141714]/90 backdrop-blur-md border border-white/[0.08] shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-xs font-bold text-red-300 uppercase tracking-wider font-mono">
              <ClockAlert className="w-4 h-4" />
              <span>Expiry Radar (&lt;60 Days: {expiringSoonItems.length})</span>
            </div>
            <Link href="/clinic/inventory" className="text-[11px] text-[#54D68C] hover:underline font-medium">
              View Expiry List
            </Link>
          </div>

          {expiringSoonItems.length === 0 ? (
            <div className="text-xs text-[#7D807B] py-4 text-center">No medicines expiring in next 60 days</div>
          ) : (
            <div className="space-y-2">
              {expiringSoonItems.slice(0, 3).map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between p-2.5 rounded-xl bg-black/30 border border-white/5 text-xs"
                >
                  <div>
                    <div className="font-medium text-white">{item.name}</div>
                    <span className="text-[10px] text-[#9A9C97]">Batch: {item.batchNumber} • Stock: {item.currentStock}</span>
                  </div>
                  <div className="text-right">
                    <span className="px-2 py-0.5 rounded-lg bg-red-500/15 text-red-300 font-mono font-bold text-xs">
                      Exp: {item.expiryDate}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Row 4: Recent Patient Bills Table */}
      <div className="p-5 rounded-2xl bg-[#141714]/90 backdrop-blur-md border border-white/[0.08] shadow-lg">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-heading font-bold text-sm text-white">Recent Clinic Invoices</h3>
            <p className="text-[11px] text-[#9A9C97]">Live patient bills, payments & receipt generation</p>
          </div>
          <Link
            href="/clinic/billing"
            className="text-xs font-semibold text-[#54D68C] hover:underline flex items-center gap-1"
          >
            <span>View All Bills</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {bills.length === 0 ? (
          <div className="py-8 text-center">
            <div className="w-12 h-12 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-center mx-auto text-[#7D807B] mb-2.5">
              <Receipt className="w-5 h-5" />
            </div>
            <p className="text-xs text-[#9A9C97] font-medium">No patient bills created yet</p>
            <button
              onClick={() => setIsNewBillOpen(true)}
              className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#54D68C]/15 hover:bg-[#54D68C]/25 text-[#54D68C] text-xs font-semibold border border-[#54D68C]/30 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create First Patient Bill</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[#9A9C97] bg-white/[0.02]">
                  <th className="py-2.5 px-3 font-semibold">Bill #</th>
                  <th className="py-2.5 px-3 font-semibold">Patient</th>
                  <th className="py-2.5 px-3 font-semibold">Doctor</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Total (₹)</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Paid (₹)</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Due (₹)</th>
                  <th className="py-2.5 px-3 font-semibold text-center">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {bills.slice(0, 6).map((bill) => (
                  <tr key={bill.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-white">{bill.billNumber}</td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-white">{bill.patientName}</div>
                      <span className="text-[10px] text-[#9A9C97]">{bill.patientPhone}</span>
                    </td>
                    <td className="py-3 px-3 text-[#9A9C97]">{bill.doctorName}</td>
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
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${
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
                    <td className="py-3 px-3 text-right space-x-1.5">
                      <button
                        onClick={() => setSelectedReceiptBill(bill)}
                        title="Print / View Receipt"
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white transition-colors"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      {canEdit && clinicBalanceDue(bill) > 0 && (
                        <button
                          onClick={() => setSelectedPaymentBill(bill)}
                          title="Collect Due Payment"
                          className="px-2.5 py-1 rounded-lg bg-[#54D68C]/15 hover:bg-[#54D68C]/25 text-[#54D68C] text-[11px] font-semibold transition-colors border border-[#54D68C]/30"
                        >
                          Collect Due
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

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

      {isExpenseOpen && <RecordExpenseModal isOpen onClose={() => setIsExpenseOpen(false)} />}
      <AddPatientModal isOpen={isAddPatientOpen} onClose={() => setIsAddPatientOpen(false)} />
      {isPurchaseOpen && <PurchaseBillModal isOpen onClose={() => setIsPurchaseOpen(false)} />}
    </div>
  );
}
