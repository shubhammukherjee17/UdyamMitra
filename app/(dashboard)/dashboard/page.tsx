'use client';

import { useAuth } from '@/hooks/useAuth';
import { useMemo, useState } from 'react';
import NumberFlow from '@number-flow/react';
import {
  Wallet,
  ShoppingBag,
  TrendingUp,
  Sparkles,
  LogOut,
  Calendar,
  Filter
} from 'lucide-react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { AreaChart, Area, PieChart, Pie, Cell, BarChart, Bar, Legend, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { usePartyBalances } from '@/hooks/usePartyBalances';
import { isPostedTransaction, partyBalanceTotals } from '@/lib/parties/ledger';
import { useTransactionStore } from '@/store/useTransactionStore';
import { useBankStore } from '@/store/useBankStore';
import { format, isSameDay, startOfMonth, endOfMonth, isWithinInterval, subMonths } from 'date-fns';

type IncomeTimeframe = 'this_month' | 'month_select' | 'all_time';

export default function DashboardPage() {
  const { user, profile, logout } = useAuth();
  const { parties, salesAvailable, purchasesAvailable } = usePartyBalances();
  const { transactions: records } = useTransactionStore();
  const transactions = useMemo(() => records.filter((row) => row.type !== 'purchase_invoice' || isPostedTransaction(row)), [records]);
  const { accounts } = useBankStore();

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

  const { 
    netWorkingCapital,
    totalBankCash,
    totalReceivables,
    totalPayables,
    periodIncome, 
    periodIncomeLabel,
    todayRevenue, 
    openInvoicesCount, 
    totalExpenseMonth, 
    recentTransactions, 
    chartData, 
    distributionData, 
    topPartiesData 
  } = useMemo(() => {
    const today = new Date();
    const currentMonthOpt = monthOptions[selectedMonthOffset] || monthOptions[0];

    // 1. Net Working Capital (Available Cash/Bank + Receivables - Payables)
    const totalBankCash = accounts.reduce((sum, a) => sum + a.currentBalance, 0);
    const { totalReceivables, totalPayables } = partyBalanceTotals(parties);

    const netWorkingCapital = totalBankCash + totalReceivables - totalPayables;


    // 2. Calculate Period Income based on timeframe filter
    let calculatedPeriodIncome = 0;
    let incomeLabel = 'This Month Income';

    if (timeframe === 'all_time') {
      incomeLabel = 'All-Time Cumulative Income';
      transactions.forEach(tx => {
        if (tx.type === 'sale_invoice') {
          calculatedPeriodIncome += tx.amountPaid;
        } else if (tx.type === 'payment_in') {
          calculatedPeriodIncome += tx.grandTotal;
        }
      });
    } else if (timeframe === 'month_select') {
      incomeLabel = `${currentMonthOpt.label} Income`;
      transactions.forEach(tx => {
        const txDate = new Date(tx.date);
        if (isWithinInterval(txDate, { start: currentMonthOpt.start, end: currentMonthOpt.end })) {
          if (tx.type === 'sale_invoice') {
            calculatedPeriodIncome += tx.amountPaid;
          } else if (tx.type === 'payment_in') {
            calculatedPeriodIncome += tx.grandTotal;
          }
        }
      });
    } else {
      // Default: 'this_month'
      incomeLabel = `${format(today, 'MMMM yyyy')} Income`;
      const thisMonthStart = startOfMonth(today);
      const thisMonthEnd = endOfMonth(today);
      transactions.forEach(tx => {
        const txDate = new Date(tx.date);
        if (isWithinInterval(txDate, { start: thisMonthStart, end: thisMonthEnd })) {
          if (tx.type === 'sale_invoice') {
            calculatedPeriodIncome += tx.amountPaid;
          } else if (tx.type === 'payment_in') {
            calculatedPeriodIncome += tx.grandTotal;
          }
        }
      });
    }

    // 3. Daily Revenue (Cash Collected Today)
    let dailyRev = 0;

    // 4. Open Invoices
    let openInvCount = 0;

    // 5. Total Expenses (Current Month or Selected Month)
    let totalExpense = 0;
    const expenseStart = timeframe === 'month_select' ? currentMonthOpt.start : startOfMonth(today);
    const expenseEnd = timeframe === 'month_select' ? currentMonthOpt.end : endOfMonth(today);

    transactions.forEach(tx => {
      const txDate = new Date(tx.date);

      if (isSameDay(txDate, today)) {
        if (tx.type === 'sale_invoice') {
          const linkedPaymentsSum = transactions
            .filter(p => p.type === 'payment_in' && p.linkedInvoiceId === tx.id)
            .reduce((sum, p) => sum + p.grandTotal, 0);
          dailyRev += (tx.amountPaid - linkedPaymentsSum);
        } else if (tx.type === 'payment_in') {
          dailyRev += tx.grandTotal;
        }
      }

      if (tx.type === 'sale_invoice' && tx.status !== 'paid') {
        openInvCount++;
      }

      if (tx.type === 'purchase_invoice') {
        if (timeframe === 'all_time') {
          totalExpense += tx.grandTotal;
        } else {
          if (isWithinInterval(txDate, { start: expenseStart, end: expenseEnd })) {
            totalExpense += tx.grandTotal;
          }
        }
      }
    });

    // 6. Recent Transactions
    const recent = [...transactions]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 5)
      .map(tx => {
        let isDebit = false;
        let amount = tx.grandTotal;

        if (tx.type === 'purchase_invoice' || tx.type === 'payment_out') {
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
          statusBadge: isDebit ? 'DEBIT' : 'CREDIT'
        };
      });

    // 7. Last 7 Days Chart Data
    const dynamicChartData = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const dayLabel = format(d, 'MMM dd');
      
      let dayRev = 0;
      let dayExp = 0;
      
      transactions.forEach(tx => {
        if (isSameDay(new Date(tx.date), d)) {
          if (tx.type === 'sale_invoice') {
            const linkedPaymentsSum = transactions
              .filter(p => p.type === 'payment_in' && p.linkedInvoiceId === tx.id)
              .reduce((sum, p) => sum + p.grandTotal, 0);
            dayRev += (tx.amountPaid - linkedPaymentsSum);
          } else if (tx.type === 'payment_in') {
            dayRev += tx.grandTotal;
          } else if (tx.type === 'purchase_invoice') {
            const linkedPaymentsSum = transactions
              .filter(p => p.type === 'payment_out' && p.linkedInvoiceId === tx.id)
              .reduce((sum, p) => sum + p.grandTotal, 0);
            dayExp += (tx.amountPaid - linkedPaymentsSum);
          } else if (tx.type === 'payment_out') {
            dayExp += tx.grandTotal;
          }
        }
      });
      
      dynamicChartData.push({
        name: dayLabel,
        Revenue: dayRev,
        Expenses: dayExp
      });
    }

    const dData = [
      { name: 'Income', value: calculatedPeriodIncome },
      { name: 'Expenses', value: totalExpense }
    ];

    const partyVolumes: Record<string, number> = {};
    transactions.forEach(tx => {
       if (tx.partyName && (tx.type === 'sale_invoice' || tx.type === 'purchase_invoice')) {
         partyVolumes[tx.partyName] = (partyVolumes[tx.partyName] || 0) + tx.grandTotal;
       }
    });

    const pData = Object.entries(partyVolumes)
      .map(([name, volume]) => ({ name, volume }))
      .sort((a, b) => b.volume - a.volume)
      .slice(0, 5);

    return {
      netWorkingCapital,
      totalBankCash,
      totalReceivables,
      totalPayables,
      periodIncome: calculatedPeriodIncome,
      periodIncomeLabel: incomeLabel,
      todayRevenue: dailyRev,
      openInvoicesCount: openInvCount,
      totalExpenseMonth: totalExpense,
      recentTransactions: recent,
      chartData: dynamicChartData,
      distributionData: dData,
      topPartiesData: pData
    };
  }, [accounts, parties, transactions, timeframe, selectedMonthOffset, monthOptions]);


  return (
    <div className="space-y-8 max-w-[1400px] mx-auto pb-12 w-full pt-4 font-sans">
      {/* Header with Logout Button */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <h1 className="text-3xl font-heading font-bold text-white tracking-tight leading-tight">Financial Intelligence</h1>
          <p className="text-[#9A9C97] font-medium text-sm mt-1">Real-time revenue, income breakdown & business vault</p>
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
      <div className="bg-[#111310] p-4 rounded-2xl border border-white/[0.08] flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Filter className="w-4 h-4 text-[#54D68C]" />
          <span>Income & Metric Timeframe:</span>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {/* Timeframe Buttons */}
          <div className="flex bg-[#2A2D28]/60 p-1 rounded-full border border-white/[0.08]">
            {([
              { value: 'this_month', label: 'This Month' },
              { value: 'month_select', label: 'Month-by-Month' },
              { value: 'all_time', label: 'All Time / Total' },
            ] as const).map((tf) => {
              const isActive = timeframe === tf.value;
              return (
                <button
                  key={tf.value}
                  onClick={() => setTimeframe(tf.value)}
                  className={`relative px-4 py-1.5 rounded-full text-xs font-bold transition-colors duration-200 focus:outline-none ${isActive ? 'text-[#062E1B]' : 'text-[#9A9C97] hover:text-white'}`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="timeframe-active-pill"
                      transition={{ type: 'spring', stiffness: 380, damping: 32, mass: 0.8 }}
                      className="absolute inset-0 rounded-full bg-[#33D17A] shadow-sm"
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
                  value={selectedMonthOffset}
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
              <h2 className="text-2xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-white flex items-center tabular-nums overflow-hidden max-w-full truncate">
                {salesAvailable && purchasesAvailable
                  ? <><span>₹</span><NumberFlow value={netWorkingCapital} format={{ notation: 'standard', maximumFractionDigits: 2 }} /></>
                  : '—'}
              </h2>
              <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-[#9A9C97] pt-1">
                <span>Liquid: <strong className="text-white">₹{totalBankCash.toFixed(2)}</strong></span>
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
                <Area type="monotone" dataKey="Revenue" stroke="#33D17A" strokeWidth={2} fillOpacity={1} fill="url(#colorRevenue)" />
                <Area type="monotone" dataKey="Expenses" stroke="#9A9C97" strokeWidth={1} strokeDasharray="4 4" fillOpacity={0} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Predictive Analysis Card */}
        <div className="col-span-1 bg-[#111310] rounded-2xl p-5 sm:p-8 border border-white/[0.08] shadow-sm flex flex-col relative overflow-hidden">
          <div className="flex items-center gap-2 mb-6">
            <Sparkles className="w-5 h-5 text-emerald-400" />
            <h3 className="text-base font-heading font-bold text-white">Predictive Analysis</h3>
          </div>

          <p className="text-zinc-400 text-sm leading-relaxed mb-auto">
            Cash flow optimization detected.<br />
            Reducing inventory lag could yield <span className="text-emerald-400 font-semibold">+12.4%</span> margin by Q4.
          </p>

          <div className="mt-8 border border-white/[0.08] p-4 rounded-xl bg-white/[0.01]">
            <div className="flex justify-between items-center mb-3">
              <span className="text-[9px] uppercase tracking-[0.2em] font-mono font-semibold text-zinc-500">Confidence Level</span>
              <span className="text-[10px] font-mono font-semibold text-emerald-400">94%</span>
            </div>
            <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
              <div className="h-full bg-emerald-500 rounded-full w-[94%]"></div>
            </div>
          </div>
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
            <p className="text-[10px] uppercase font-semibold font-mono text-[#54D68C] tracking-[0.15em]">{periodIncomeLabel}</p>
            <p className="text-xl sm:text-2xl font-bold text-white mt-1 flex items-center tabular-nums overflow-hidden max-w-full truncate">
              <span>₹</span><NumberFlow value={periodIncome} format={{ maximumFractionDigits: 2 }} />
            </p>
          </div>
        </div>

        {/* Daily Revenue */}
        <div className="bg-[#111310] rounded-2xl p-6 border border-white/[0.08] flex items-center gap-5 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-blue-500/10 flex flex-shrink-0 items-center justify-center border border-blue-500/20">
            <ShoppingBag className="w-6 h-6 text-blue-400" />
          </div>
          <div>
            <p className="text-[10px] uppercase font-semibold font-mono text-[#9A9C97] tracking-[0.15em]">Daily Revenue (Today)</p>
            <p className="text-xl sm:text-2xl font-bold text-white mt-1 flex items-center tabular-nums overflow-hidden max-w-full truncate">
              <span>₹</span><NumberFlow value={todayRevenue} format={{ maximumFractionDigits: 2 }} />
            </p>
          </div>
        </div>

        {/* Period Expenses */}
        <div className="bg-[#111310] rounded-2xl p-6 border border-white/[0.08] flex items-center gap-5 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-zinc-500/10 flex flex-shrink-0 items-center justify-center border border-zinc-500/20">
            <Wallet className="w-6 h-6 text-[#9A9C97]" />
          </div>
          <div>
            <p className="text-[10px] uppercase font-semibold font-mono text-[#9A9C97] tracking-[0.15em]">Expenses ({timeframe === 'all_time' ? 'All Time' : 'Period'})</p>
            <p className="text-xl sm:text-2xl font-bold text-white mt-1 flex items-center tabular-nums overflow-hidden max-w-full truncate">
              <span>₹</span><NumberFlow value={totalExpenseMonth} format={{ maximumFractionDigits: 2 }} />
            </p>
          </div>
        </div>

      </div>

      {/* Row 3: Advanced Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Transaction Distribution */}
        <div className="bg-[#111310] rounded-2xl p-6 border border-white/[0.08] shadow-sm flex flex-col">
          <h3 className="text-lg font-heading font-bold text-white mb-1">Cash Distribution</h3>
          <p className="text-[9px] font-mono font-semibold uppercase text-[#9A9C97] tracking-[0.2em] mb-6">Income vs Expenses ({periodIncomeLabel})</p>
          <div className="flex-1 min-h-[250px] w-full relative">
            {distributionData[0].value === 0 && distributionData[1].value === 0 ? (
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
            recentTransactions.map((tx, idx) => (
              <div key={idx} className="flex items-center justify-between px-8 py-4 hover:bg-white/[0.02] transition-colors group">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-xl bg-white/[0.03] border border-white/[0.08] flex flex-shrink-0 items-center justify-center transition-colors">
                    <span className="text-[#9A9C97] font-semibold text-sm uppercase">
                      {tx.title.charAt(0)}
                    </span>
                  </div>
                  <div>
                    <p className="text-sm font-heading font-bold text-white">{tx.title}</p>
                    <p className="text-xs font-medium text-[#9A9C97] mt-0.5">{tx.subtitle}</p>
                  </div>
                </div>

                <div className="text-right flex flex-col items-end gap-1.5">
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
