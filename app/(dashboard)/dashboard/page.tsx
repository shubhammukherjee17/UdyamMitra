'use client';

import { useAuth } from '@/hooks/useAuth';
import { useMemo, useState } from 'react';
import NumberFlow from '@number-flow/react';
import {
  Wallet,
  ShoppingBag,
  TrendingUp,
  Calendar,
  Filter
} from 'lucide-react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { AreaChart, Area, PieChart, Pie, Cell, BarChart, Bar, Legend, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { usePartyBalances } from '@/hooks/usePartyBalances';
import { excludeVoidedPayments, isPostedTransaction, moneyPaise, partyBalanceTotals } from '@/lib/parties/ledger';
import { useTransactionStore } from '@/store/useTransactionStore';
import { topFive } from '@/lib/workspace/ranking';
import { useBankStore } from '@/store/useBankStore';
import { manualAccountTotals } from '@/lib/banking/accounts';
import { useOperationalCashFlow } from '@/hooks/useOperationalCashFlow';
import { cashTotals, dailyCashTotals, visibleCashTotals } from '@/lib/transactions/cashFlow';
import { format, startOfMonth, endOfMonth, subDays, subMonths } from 'date-fns';

type IncomeTimeframe = 'this_month' | 'month_select' | 'all_time';

export default function DashboardPage() {
  const { user, profile, isOwner, isClinic, business, checkPermission } = useAuth();
  const ready = useTransactionStore(state => state.transactionsReady && !state.isLoading);
  const { parties, salesAvailable, purchasesAvailable } = usePartyBalances();
  const records = useTransactionStore(state => state.transactions);
  const transactions = useMemo(() => excludeVoidedPayments(records).filter(row =>
    row.type === 'purchase_order' || row.type === 'estimate' || isPostedTransaction(row)), [records]);
  const { accounts, accountsReady } = useBankStore();
  const { movements, visibility, loading: cashLoading } = useOperationalCashFlow();

  const [timeframe, setTimeframe] = useState<IncomeTimeframe>('this_month');
  const [selectedMonthOffset, setSelectedMonthOffset] = useState<number>(0); // 0 = current month, 1 = last month, 2 = 2 months ago...

  // Generate last 12 months list for month-by-month selector
  const monthOptions = useMemo(() => {
    const list = [];
    const today = new Date();
    for (let i = 0; i < 12; i++) {
      const d = subMonths(today, i);
      list.push({
        offset: i,
        label: format(d, 'MMMM yyyy'),
        start: startOfMonth(d),
        end: endOfMonth(d)
      });
    }
    return list;
  }, []);

  const { periodLabel, periodCash, distributionData } = useMemo(() => {
    const currentMonthOpt = monthOptions[selectedMonthOffset] || monthOptions[0];
    const period = timeframe === 'all_time' ? undefined
      : timeframe === 'month_select' ? currentMonthOpt : monthOptions[0];
    const periodLabel = period?.label ?? 'All time';
    const periodCash = visibleCashTotals(cashTotals(movements, period ? {
      start: format(period.start, 'yyyy-MM-dd'), end: format(period.end, 'yyyy-MM-dd'),
    } : undefined), visibility);
    const dData = [
      { name: 'Inflows', value: periodCash.inflows },
      { name: 'Outflows', value: periodCash.outflows },
    ];
    return { periodLabel, periodCash, distributionData: dData };
  }, [timeframe, selectedMonthOffset, monthOptions, movements, visibility]);

  const { netWorkingCapital, totalBankCash, totalReceivables, totalPayables } = useMemo(() => {
    // 1. Net Working Capital (Available Cash/Bank + Receivables - Payables)
    const totalBankCash = manualAccountTotals(accounts).total;
    const { totalReceivables, totalPayables } = partyBalanceTotals(parties);

    const netWorkingCapital = (moneyPaise(totalBankCash) + moneyPaise(totalReceivables) - moneyPaise(totalPayables)) / 100;


    return { netWorkingCapital, totalBankCash, totalReceivables, totalPayables };
  }, [accounts, parties]);

  const { recentTransactions, topPartiesData } = useMemo(() => {
    const today = new Date();
    const recent = topFive(transactions.filter(tx => tx.status !== 'cancelled'), tx => Date.parse(tx.date))
      .map(tx => {
        let isDebit = false;
        let amount = tx.grandTotal;

        if (tx.type === 'purchase_invoice' || tx.type === 'payment_out' || tx.type === 'sales_credit_note') {
          isDebit = true;
          amount = tx.grandTotal;
        }

        let txTypeLabel = '';
        if (tx.type === 'sale_invoice') txTypeLabel = 'Sale Invoice';
        else if (tx.type === 'purchase_invoice') txTypeLabel = 'Purchase Bill';
        else if (tx.type === 'payment_in') txTypeLabel = 'Payment Received';
        else if (tx.type === 'payment_out') txTypeLabel = 'Payment Sent';
        else if (tx.type === 'purchase_order') txTypeLabel = 'Purchase Order';
        else if (tx.type === 'estimate') txTypeLabel = 'Estimate';
        else if (tx.type === 'sales_credit_note') txTypeLabel = 'Sales Credit Note';
        else if (tx.type === 'purchase_debit_note') txTypeLabel = 'Purchase Debit Note';

        const partyName = tx.partyName || 'Unknown';
        const diffHours = Math.floor((today.getTime() - new Date(tx.date).getTime()) / (1000 * 60 * 60));
        let timeStr = '';
        if (diffHours < 24) {
          timeStr = diffHours <= 0 ? 'Just now' : `${diffHours} hours ago`;
        } else {
          const diffDays = Math.floor(diffHours / 24);
          if (diffDays === 1) timeStr = 'Yesterday';
          else timeStr = `${diffDays} days ago`;
        }

        return {
          id: tx.id,
          title: partyName,
          subtitle: `${txTypeLabel} • ${timeStr}`,
          amount,
          isDebit,
          statusBadge: tx.returnOfId ? 'RETURN' : isDebit ? 'DEBIT' : 'CREDIT'
        };
      });

    const partyVolumes = new Map<string, { name: string; volume: number }>();
    transactions.forEach(tx => {
       const returned = tx.type === 'sales_credit_note' || tx.type === 'purchase_debit_note';
       if (tx.partyName && (returned || tx.type === 'sale_invoice' || tx.type === 'purchase_invoice')) {
         const key = tx.partyId && tx.partyId !== 'walk-in' ? tx.partyId : 'name:' + tx.partyName;
         const entry = partyVolumes.get(key) ?? { name: tx.partyName, volume: 0 };
         entry.volume += (returned ? -1 : 1) * moneyPaise(tx.grandTotal);
         partyVolumes.set(key, entry);
       }
    });

    const pData = topFive(partyVolumes.values(), entry => entry.volume)
      .filter(entry => entry.volume > 0)
      .map(({ name, volume }) => ({ name, volume: volume / 100 }));

    return { recentTransactions: recent, topPartiesData: pData };
  }, [transactions]);

  const { chartData, todayInflows } = useMemo(() => {
    const today = new Date();
    const days = Array.from({ length: 7 }, (_, index) => subDays(today, 6 - index));
    const totals = dailyCashTotals(movements, days.map(day => format(day, 'yyyy-MM-dd')));
    const dynamicChartData = days.map((day, index) => {
      const { inflows, outflows } = visibleCashTotals(totals[index], visibility);
      return { name: format(day, 'MMM dd'), Inflows: inflows, Outflows: outflows };
    });
    const todayInflows = dynamicChartData[6].Inflows;

    return { chartData: dynamicChartData, todayInflows };
  }, [movements, visibility]);


  return (
    <div className="space-y-8 max-w-[1400px] mx-auto pb-12 w-full pt-4 font-sans">
      {isOwner && ready && !records.some(row => row.type === 'sale_invoice' && isPostedTransaction(row)) &&
        (!isClinic || !records.length) && <section aria-label="Getting started" className="rounded-2xl border border-emerald-800 bg-emerald-950/30 p-5 sm:p-7">
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-300">Getting started</p>
          <h2 className="mt-2 text-2xl font-semibold text-white">{isClinic ? 'Open your clinic workspace' : 'Create your first invoice'}</h2>
          <p className="mt-2 max-w-xl text-sm text-zinc-300">{isClinic
            ? 'Set up your clinic, add patients and create bills from the clinic workspace.'
            : ['services', 'software'].includes(business?.industry ?? '')
              ? 'Add a service, set your fee and record payment. You can share the PDF as soon as you save.'
              : 'Add an item while you bill. Choose how much you received, then print or share the invoice.'}</p>
          <div className="mt-5 flex flex-wrap items-center gap-4 text-sm font-semibold">
            <Link href={isClinic ? '/clinic' : '/sales/new'} className="rounded-xl bg-emerald-400 px-4 py-3 text-black">{isClinic ? 'Open clinic' : 'Create first invoice'}</Link>
            {!isClinic && checkPermission('inventory', 'edit') && <Link href="/inventory/import" className="text-emerald-200 underline">Import items</Link>}
            {!isClinic && checkPermission('expenses', 'edit') && <Link href="/expenses" className="text-emerald-200 underline">Record an expense</Link>}
          </div>
        </section>}
      {/* Header with Logout Button */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <h1 className="text-3xl font-heading font-bold text-white tracking-tight leading-tight">Financial Intelligence</h1>
          <p className="text-[#9A9C97] font-medium text-sm mt-1">Cash flow, balances, and recent activity</p>
        </div>

        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-[#33D17A]/20 bg-[#33D17A]/10">
            <div className="w-1.5 h-1.5 rounded-full bg-[#54D68C] animate-pulse"></div>
            <span className="text-[10px] uppercase font-semibold font-mono tracking-[0.2em] text-[#54D68C]">Vault Active</span>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full border border-white/10 overflow-hidden bg-white/[0.02] flex flex-shrink-0 items-center justify-center">
              {user?.photoURL ? (
                <img src={user.photoURL} alt="Profile" className="w-full h-full object-cover" />
              ) : (
                <span className="text-[#54D68C] font-bold text-sm uppercase">
                  {(profile?.name || user?.displayName || user?.email || 'A').charAt(0)}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Income Filter Bar (This Month / Month-by-Month / All Time) */}
      <div className="bg-[#111310] p-4 rounded-2xl border border-white/[0.08] flex flex-wrap flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Filter className="w-4 h-4 text-[#54D68C]" />
          <span>Cash flow period</span>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {/* Timeframe Buttons */}
          <div className="grid grid-cols-3 w-full sm:w-auto sm:flex bg-[#2A2D28]/60 p-1 rounded-2xl sm:rounded-full border border-white/[0.08]">
            {([
              { value: 'this_month', label: 'This Month' },
              { value: 'month_select', label: 'Month-by-Month' },
              { value: 'all_time', label: 'All Time / Total' },
            ] as const).map((tf) => {
              const isActive = timeframe === tf.value;
              return (
                <button
                  key={tf.value} aria-pressed={isActive}
                  onClick={() => setTimeframe(tf.value)}
                  className={`relative min-h-11 min-w-0 px-1 sm:px-4 py-1.5 rounded-xl sm:rounded-full text-xs font-bold transition-colors duration-200 ${isActive ? 'text-[#062E1B]' : 'text-[#9A9C97] hover:text-white'}`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="timeframe-active-pill"
                      transition={{ type: 'spring', stiffness: 380, damping: 32, mass: 0.8 }}
                      className="absolute inset-0 rounded-xl sm:rounded-full bg-[#33D17A] shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{tf.label}</span>
                </button>
              );
            })}
          </div>

          {/* Month Selector Dropdown (Shown when Month-by-Month is selected) */}
          <AnimatePresence>
            {timeframe === 'month_select' && (
              <motion.div
                key="month-selector"
                initial={{ opacity: 0, width: 0, scale: 0.9 }}
                animate={{ opacity: 1, width: 'auto', scale: 1 }}
                exit={{ opacity: 0, width: 0, scale: 0.9 }}
                transition={{ type: 'spring', stiffness: 380, damping: 32, mass: 0.8 }}
                className="flex items-center gap-2 bg-[#2A2D28] px-3 py-1.5 rounded-full border border-white/10 overflow-hidden whitespace-nowrap"
              >
                <Calendar className="w-3.5 h-3.5 text-[#54D68C] shrink-0" />
                <select
                  aria-label="Cash flow month" value={selectedMonthOffset}
                  onChange={(e) => setSelectedMonthOffset(Number(e.target.value))}
                  className="bg-transparent text-xs font-bold text-white focus:outline-none cursor-pointer"
                >
                  {monthOptions.map((m) => (
                    <option key={m.offset} value={m.offset} className="bg-[#111310] text-white">
                      {m.label}
                    </option>
                  ))}
                </select>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Row 1: Working Capital & Predictive Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* Net Working Capital Card (Span 2) */}
        <div className="lg:col-span-2 bg-[#111310] rounded-2xl p-5 sm:p-8 border border-white/[0.08] shadow-lg relative overflow-hidden group">
          <div className="flex justify-between items-start">
            <div className="space-y-2 z-10 max-w-full overflow-hidden">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[10px] uppercase tracking-[0.2em] font-mono font-semibold text-[#9A9C97]">Net Working Capital</p>
                <span className="text-[9px] font-mono text-[#54D68C] bg-[#33D17A]/10 px-2 py-0.5 rounded border border-[#33D17A]/20">Cash + Receivables - Payables</span>
              </div>
              <h2 className="text-2xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-white flex items-center tabular-nums overflow-x-auto max-w-full whitespace-nowrap [&>*]:shrink-0">
                {salesAvailable && purchasesAvailable && accountsReady
                  ? <><span>₹</span><NumberFlow value={netWorkingCapital} format={{ notation: 'standard', maximumFractionDigits: 2 }} /></>
                  : '—'}
              </h2>
              <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-[#9A9C97] pt-1">
                <span>Liquid: <strong className="text-white">{accountsReady ? `₹${totalBankCash.toFixed(2)}` : '—'}</strong></span>
                <span>Receivables: <strong className="text-[#54D68C]">{salesAvailable ? `₹${totalReceivables.toFixed(2)}` : '—'}</strong></span>
                <span>Payables: <strong className="text-orange-400">{purchasesAvailable ? `₹${totalPayables.toFixed(2)}` : '—'}</strong></span>
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-center z-10">
              <TrendingUp className="w-5 h-5 text-[#54D68C]" />
            </div>
          </div>


          {/* Cash Flow Area Chart */}
          <div className="h-40 mt-8 -mx-2 z-10 relative cursor-crosshair">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#33D17A" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#33D17A" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <Tooltip 
                  contentStyle={{ backgroundColor: '#111310', borderColor: 'rgba(255,255,255,0.1)', borderRadius: '12px', color: '#fff', fontSize: '12px', fontWeight: 'bold' }}
                  itemStyle={{ fontSize: '12px', fontWeight: 'bold' }}
                  cursor={{ stroke: '#44464F', strokeWidth: 1, strokeDasharray: '4 4' }}
                />
                <XAxis dataKey="name" hide />
                <YAxis hide domain={[0, 'auto']} />
                <Area type="monotone" dataKey="Inflows" stroke="#33D17A" strokeWidth={2} fillOpacity={1} fill="url(#colorRevenue)" />
                <Area type="monotone" dataKey="Outflows" stroke="#9A9C97" strokeWidth={1} strokeDasharray="4 4" fillOpacity={0} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="col-span-1 rounded-2xl border border-white/[0.08] bg-[#111310] p-5 shadow-sm sm:p-8">
          <h2 className="text-base font-heading font-bold text-white">Net Operating Cash Flow</h2>
          <p className="mt-2 text-sm text-zinc-400">{periodLabel}</p>
          <p className="mt-4 text-2xl font-bold text-white">
            {periodCash.net === null ? (cashLoading ? 'Loading…' : 'Unavailable') : <>₹<NumberFlow value={periodCash.net} format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }} /></>}
          </p>
        </div>

      </div>
      {/* Row 2: 3 KPI Metrics (Dynamic Income, Daily Rev, Expenses) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">

        {/* Filtered Income Card (Monthly / Month-by-Month / All Time) */}
        <div className="bg-[#111310] rounded-2xl p-6 border border-[#33D17A]/20 bg-gradient-to-br from-[#33D17A]/5 to-transparent flex items-center gap-5 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-[#33D17A]/15 flex flex-shrink-0 items-center justify-center border border-[#33D17A]/30">
            <TrendingUp className="w-6 h-6 text-[#54D68C]" />
          </div>
          <div>
            <p className="text-[10px] uppercase font-semibold font-mono text-[#54D68C] tracking-[0.15em]">Cash Inflows ({periodLabel})</p>
            <p className="text-xl sm:text-2xl font-bold text-white mt-1 flex items-center tabular-nums overflow-x-auto max-w-full whitespace-nowrap [&>*]:shrink-0">
              {periodCash.inflows === null ? (cashLoading ? 'Loading…' : 'Unavailable') : <>₹<NumberFlow value={periodCash.inflows} format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }} /></>}
            </p>
          </div>
        </div>

        {/* Daily Revenue */}
        <div className="bg-[#111310] rounded-2xl p-6 border border-white/[0.08] flex items-center gap-5 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-blue-500/10 flex flex-shrink-0 items-center justify-center border border-blue-500/20">
            <ShoppingBag className="w-6 h-6 text-blue-400" />
          </div>
          <div>
            <p className="text-[10px] uppercase font-semibold font-mono text-[#9A9C97] tracking-[0.15em]">Cash Inflows Today</p>
            <p className="text-xl sm:text-2xl font-bold text-white mt-1 flex items-center tabular-nums overflow-x-auto max-w-full whitespace-nowrap [&>*]:shrink-0">
              {todayInflows === null ? (cashLoading ? 'Loading…' : 'Unavailable') : <>₹<NumberFlow value={todayInflows} format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }} /></>}
            </p>
          </div>
        </div>

        {/* Period Expenses */}
        <div className="bg-[#111310] rounded-2xl p-6 border border-white/[0.08] flex items-center gap-5 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-zinc-500/10 flex flex-shrink-0 items-center justify-center border border-zinc-500/20">
            <Wallet className="w-6 h-6 text-[#9A9C97]" />
          </div>
          <div>
            <p className="text-[10px] uppercase font-semibold font-mono text-[#9A9C97] tracking-[0.15em]">Cash Outflows ({periodLabel})</p>
            <p className="text-xl sm:text-2xl font-bold text-white mt-1 flex items-center tabular-nums overflow-x-auto max-w-full whitespace-nowrap [&>*]:shrink-0">
              {periodCash.outflows === null ? (cashLoading ? 'Loading…' : 'Unavailable') : <>₹<NumberFlow value={periodCash.outflows} format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }} /></>}
            </p>
          </div>
        </div>

      </div>

      {/* Row 3: Advanced Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Transaction Distribution */}
        <div className="bg-[#111310] rounded-2xl p-6 border border-white/[0.08] shadow-sm flex flex-col">
          <h3 className="text-lg font-heading font-bold text-white mb-1">Cash Distribution</h3>
          <p className="text-[9px] font-mono font-semibold uppercase text-[#9A9C97] tracking-[0.2em] mb-6">Inflows and outflows ({periodLabel})</p>
          <div className="flex-1 min-h-[250px] w-full relative">
            {periodCash.net === null ? (
              <div className="absolute inset-0 flex items-center justify-center text-sm text-zinc-400">{cashLoading ? 'Loading cash flow…' : 'Cash distribution unavailable'}</div>
            ) : distributionData[0].value === 0 && distributionData[1].value === 0 ? (
               <div className="absolute inset-0 flex items-center justify-center text-sm font-medium text-[#9A9C97]">No transaction data for this period</div>
            ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={distributionData}
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={85}
                      paddingAngle={5}
                      dataKey="value"
                      stroke="none"
                    >
                      <Cell fill="#33D17A" />
                      <Cell fill="#FFB4AB" />
                    </Pie>
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#111310', borderColor: 'rgba(255,255,255,0.1)', borderRadius: '12px', color: '#fff', fontSize: '12px', fontWeight: 'bold' }}
                      itemStyle={{ color: '#fff' }}
                      formatter={(value: number | string | undefined) => `₹${Number(value || 0).toLocaleString('en-IN')}`}
                    />
                    <Legend verticalAlign="bottom" height={36} iconType="circle" wrapperStyle={{ fontSize: '12px', fontWeight: 'bold', color: '#9A9C97' }}/>
                  </PieChart>
                </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Top Parties */}
        <div className="bg-[#111310] rounded-2xl p-6 border border-white/[0.08] shadow-sm flex flex-col">
          <h3 className="text-lg font-heading font-bold text-white mb-1">Top Parties</h3>
          <p className="text-[9px] font-mono font-semibold uppercase text-[#9A9C97] tracking-[0.2em] mb-6">Volume Distribution</p>
          <div className="flex-1 min-h-[250px] w-full relative">
            {topPartiesData.length === 0 ? (
               <div className="absolute inset-0 flex items-center justify-center text-sm font-medium text-[#9A9C97]">No party volume data</div>
            ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topPartiesData} layout="vertical" margin={{ top: 0, right: 20, left: 20, bottom: 0 }}>
                    <XAxis type="number" hide />
                    <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{ fill: '#9A9C97', fontSize: 12, fontWeight: 'bold' }} width={80} />
                    <Tooltip 
                      cursor={{ fill: '#2A2D28', opacity: 0.4 }}
                      contentStyle={{ backgroundColor: '#111310', borderColor: 'rgba(255,255,255,0.1)', borderRadius: '12px', color: '#fff', fontSize: '12px', fontWeight: 'bold' }}
                      formatter={(value: number | string | undefined) => [`₹${Number(value || 0).toLocaleString('en-IN')}`, 'Volume']}
                    />
                    <Bar dataKey="volume" fill="#33D17A" radius={[0, 8, 8, 0]} barSize={20}>
                       {
                         topPartiesData.map((entry, index) => (
                           <Cell key={`cell-${index}`} fill={index % 2 === 0 ? '#33D17A' : '#54D68C'} />
                         ))
                       }
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Row 4: Recent Transactions */}
      <div className="bg-[#111310] rounded-2xl border border-white/[0.08] overflow-hidden shadow-sm">
        <div className="px-8 py-5 flex items-center justify-between border-b border-white/[0.08]">
          <h2 className="text-lg font-heading font-bold text-white">Recent Transactions</h2>
          <Link href="/reports" className="text-[10px] font-mono font-semibold tracking-[0.2em] uppercase text-[#9A9C97] hover:text-white transition-colors">
            View Archive
          </Link>
        </div>

        <div className="divide-y divide-white/[0.08]">
          {recentTransactions.length === 0 ? (
            <div className="p-8 text-center text-[#9A9C97] text-sm font-medium">No recent transactions.</div>
          ) : (
            recentTransactions.map(tx => (
              <div key={tx.id} className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-8 py-4 hover:bg-white/[0.02] transition-colors group">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white/[0.03] border border-white/[0.08] flex flex-shrink-0 items-center justify-center transition-colors">
                    <span className="text-[#9A9C97] font-semibold text-sm uppercase">
                      {tx.title.charAt(0)}
                    </span>
                  </div>
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <p className="text-sm font-heading font-bold text-white">{tx.title}</p>
                    <p className="text-xs font-medium text-[#9A9C97] mt-0.5">{tx.subtitle}</p>
                  </div>
                </div>

                <div className="ml-auto text-right flex flex-col items-end gap-1.5">
                  <p className={`text-sm font-bold tracking-tight tabular-nums ${tx.isDebit ? 'text-[#FFB4AB]' : 'text-[#54D68C]'}`}>
                    {tx.isDebit ? '-' : '+'}₹{tx.amount.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                  </p>
                  <span className={`text-[9px] font-semibold uppercase tracking-[0.2em] font-mono px-2.5 py-0.5 rounded-full border ${tx.isDebit ? 'bg-red-500/10 text-red-400 border-red-500/20' : 'bg-[#33D17A]/15 text-[#54D68C] border-[#33D17A]/30'
                    }`}>
                    {tx.statusBadge}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

    </div>
  );
}
