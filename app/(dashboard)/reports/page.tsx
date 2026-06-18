'use client';

import { useState, useMemo, useEffect } from 'react';
import NumberFlow from '@number-flow/react';
import { useTransactionStore } from '@/store/useTransactionStore';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useExpenseStore } from '@/store/useExpenseStore';
import { useReportStore } from '@/store/useReportStore';
import { useNotificationStore } from '@/store/useNotificationStore';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { Download, FileText, PieChart, TrendingUp, Users, Package, Lock, Filter, Save, Share2, ChevronLeft, ChevronRight, Bookmark, MessageCircle } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import Link from 'next/link';
import { format, parseISO, startOfMonth, endOfMonth, isWithinInterval, differenceInDays } from 'date-fns';
import { downloadPDF, downloadCSV, ExportColumn } from '@/utils/export';
import { sendWhatsAppReminder } from '@/utils/whatsapp';

export default function ReportsPage() {
  const { isPremium, profile } = useAuth();
  const { transactions, isLoading: txLoading } = useTransactionStore();
  const { items, parties, isLoading: itemsLoading } = useMasterDataStore();
  const { expenses, isLoading: expLoading, setBusinessId: setExpBusinessId } = useExpenseStore();
  const { saveSnapshot, setBusinessId: setReportBusinessId } = useReportStore();
  const { addNotification } = useNotificationStore();

  const [activeTab, setActiveTab] = useState<'pnl' | 'gst' | 'stock' | 'outstanding' | 'dead_stock' | 'sales_party' | 'sales_item'>('pnl');

  // Filters State
  const [startDate, setStartDate] = useState(format(startOfMonth(new Date()), 'yyyy-MM-dd'));
  const [endDate, setEndDate] = useState(format(endOfMonth(new Date()), 'yyyy-MM-dd'));
  const [filterPartyId, setFilterPartyId] = useState('all');
  const [filterItemId, setFilterItemId] = useState('all');

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  useEffect(() => {
    if (isPremium && profile) {
       setExpBusinessId(profile.currentBusinessId || null);
       setReportBusinessId(profile.currentBusinessId || null);
    }
  }, [isPremium, profile, setExpBusinessId, setReportBusinessId]);

  const handleTabChange = (tab: typeof activeTab) => {
    setActiveTab(tab);
    setCurrentPage(1);
  };

  const isLoading = txLoading || itemsLoading || expLoading;

  // ---------------------------------------------------------------------------
  // DATA CALCULATION & FILTERING
  // ---------------------------------------------------------------------------
  
  const filteredTx = useMemo(() => {
    const start = parseISO(startDate);
    const end = parseISO(endDate);
    // Include the end of the day for the end date to ensure inclusive filtering
    end.setHours(23, 59, 59, 999);

    return transactions.filter(t => {
      try {
        const date = parseISO(t.date);
        const inDateRange = date >= start && date <= end;
        const matchesParty = filterPartyId === 'all' || t.partyId === filterPartyId;
        const matchesItem = filterItemId === 'all' || t.items.some(i => i.itemId === filterItemId);
        
        return inDateRange && matchesParty && matchesItem;
      } catch {
        return false;
      }
    });
  }, [transactions, startDate, endDate, filterPartyId, filterItemId]);

  const filteredExpenses = useMemo(() => {
    const start = parseISO(startDate);
    const end = parseISO(endDate);
    end.setHours(23, 59, 59, 999);

    return expenses.filter(e => {
      try {
        const date = parseISO(e.date);
        const inDateRange = date >= start && date <= end;
        // Expenses don't strictly tie to items, and party is optional, but we filter if applicable
        const matchesParty = filterPartyId === 'all' || e.partyId === filterPartyId;
        return inDateRange && matchesParty;
      } catch {
        return false;
      }
    });
  }, [expenses, startDate, endDate, filterPartyId]);

  if (false && !isPremium) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
        <div className="w-16 h-16 rounded-full bg-brand-primary/10 border border-brand-primary/20 flex items-center justify-center mb-6">
          <Lock className="w-8 h-8 text-brand-primary" />
        </div>
        <h2 className="text-2xl font-heading font-semibold text-white mb-2">Premium Feature Locked</h2>
        <p className="text-zinc-500 font-medium max-w-md mb-8">
          Detailed business reporting, GST reconciliation, and stock analytics are available exclusively for Premium subscribers.
        </p>
        <Link href="/#pricing" className="bg-brand-primary text-black px-8 py-3 rounded-full font-heading font-semibold hover:bg-brand-primary/90 transition-all active:scale-[0.98] shadow-sm">
          Upgrade to Professional
        </Link>
      </div>
    );
  }

  // Profit & Loss Calc
  const salesTx = filteredTx.filter(t => t.type === 'sale_invoice');
  const sales = salesTx.reduce((sum, t) => sum + t.subTotal, 0); 
  
  const cogs = salesTx.reduce((totalCogs, tx) => {
    return totalCogs + tx.items.reduce((itemCogs, item) => {
      return itemCogs + (item.quantity * (item.purchasePrice || 0));
    }, 0);
  }, 0);

  const grossProfit = sales - cogs;
  
  const totalInventoryLoss = filteredExpenses.filter(e => e.isInventoryLoss).reduce((sum, e) => sum + e.amount, 0);
  const operatingExpenses = filteredExpenses.filter(e => !e.isInventoryLoss).reduce((sum, e) => sum + e.amount, 0);
  const totalExpenses = operatingExpenses + totalInventoryLoss;
  
  const netProfit = grossProfit - totalExpenses;

  // Chart Data preparation
  const chartData = [
    { name: 'Sales', amount: sales, fill: '#3b82f6' },
    { name: 'COGS', amount: cogs, fill: '#ef4444' },
    { name: 'Expenses', amount: totalExpenses, fill: '#eab308' },
    { name: 'Net Profit', amount: netProfit, fill: netProfit >= 0 ? '#22c55e' : '#f97316' }
  ];

  // GST Calc
  const outputGST = salesTx.reduce((sum, t) => sum + t.taxAmountTotal, 0);
  const inputGST = filteredTx.filter(t => t.type === 'purchase_invoice').reduce((sum, t) => sum + t.taxAmountTotal, 0);
  const gstLiability = outputGST - inputGST;

  // Outstanding Calc
  // Note: Outstanding is an absolute state of current balances, date filters usually don't apply to "Current Balance"
  // but if we filter by party, we show just them.
  let activeParties = parties;
  if (filterPartyId !== 'all') {
    activeParties = parties.filter(p => p.id === filterPartyId);
  }

  const receivables = activeParties.filter(p => p.type === 'customer' && p.currentBalance < 0).sort((a, b) => Math.abs(b.currentBalance) - Math.abs(a.currentBalance));
  const payables = activeParties.filter(p => p.type === 'vendor' && p.currentBalance > 0).sort((a, b) => b.currentBalance - a.currentBalance);
  
  const totalReceivables = receivables.reduce((sum, p) => sum + Math.abs(p.currentBalance), 0);
  const totalPayables = payables.reduce((sum, p) => sum + Math.abs(p.currentBalance), 0);

  // Dead Stock Calc (Stock > 0 but not sold in last 30 days)
  let activeItems = items.filter(i => i.type === 'product');
  if (filterItemId !== 'all') {
    activeItems = activeItems.filter(i => i.id === filterItemId);
  }

  const deadStockItemsRaw = activeItems.filter(item => {
    if (item.currentStock <= 0) return false;
    const lastSaleTx = transactions.find(t => t.type === 'sale_invoice' && t.items.some(i => i.itemId === item.id));
    if (!lastSaleTx) return true;
    const daysSinceLastSale = differenceInDays(new Date(), new Date(lastSaleTx.date));
    return daysSinceLastSale > 30;
  });
  const deadStockItems = deadStockItemsRaw.sort((a, b) => (b.currentStock * b.purchasePrice) - (a.currentStock * a.purchasePrice));
  const deadStockValue = deadStockItems.reduce((sum, i) => sum + (i.currentStock * i.purchasePrice), 0);

  // Sales by Retailer Calc
  const salesByPartyRaw: Record<string, { name: string, total: number, invoices: number }> = {};
  salesTx.forEach(tx => {
    if (tx.partyId) {
      if (!salesByPartyRaw[tx.partyId]) {
        const pName = parties.find(p => p.id === tx.partyId)?.name || 'Unknown Party';
        salesByPartyRaw[tx.partyId] = { name: pName, total: 0, invoices: 0 };
      }
      salesByPartyRaw[tx.partyId].total += tx.grandTotal;
      salesByPartyRaw[tx.partyId].invoices += 1;
    }
  });
  const salesByParty = Object.values(salesByPartyRaw).sort((a, b) => b.total - a.total);

  // Sales by Item Calc
  const salesByItemRaw: Record<string, { name: string, quantity: number, revenue: number }> = {};
  salesTx.forEach(tx => {
    tx.items.forEach(lineItem => {
      // Respect item filter if active
      if (filterItemId !== 'all' && lineItem.itemId !== filterItemId) return;
      if (!salesByItemRaw[lineItem.itemId]) {
        const iName = items.find(i => i.id === lineItem.itemId)?.name || 'Unknown Item';
        salesByItemRaw[lineItem.itemId] = { name: iName, quantity: 0, revenue: 0 };
      }
      salesByItemRaw[lineItem.itemId].quantity += lineItem.quantity;
      salesByItemRaw[lineItem.itemId].revenue += lineItem.totalAmount;
    });
  });
  const salesByItem = Object.values(salesByItemRaw).sort((a, b) => b.revenue - a.revenue);

  // ---------------------------------------------------------------------------
  // EXPORT & SAVE ACTIONS
  // ---------------------------------------------------------------------------

  const handleExportPDF = () => {
    let title = '';
    let cols: ExportColumn[] = [];
    let rows: Record<string, unknown>[] = [];
    let summary: Record<string, string | number> = {};

    if (activeTab === 'pnl') {
      title = 'Profit & Loss Statement';
      summary = {
        'Total Revenue': `Rs. ${sales.toFixed(2)}`,
        'COGS': `Rs. ${cogs.toFixed(2)}`,
        'Gross Profit': `Rs. ${grossProfit.toFixed(2)}`,
        'Operating Expenses': `Rs. ${operatingExpenses.toFixed(2)}`,
        'Inventory Loss': `Rs. ${totalInventoryLoss.toFixed(2)}`,
        'Total Expenses': `Rs. ${totalExpenses.toFixed(2)}`,
        'Net Profit': `Rs. ${netProfit.toFixed(2)}`
      };
      // Minimal table for PNL export
      cols = [{ header: 'Metric', dataKey: 'metric' }, { header: 'Amount (Rs)', dataKey: 'amount' }];
      rows = [
        { metric: 'Sales Revenue', amount: sales.toFixed(2) },
        { metric: 'Cost of Goods Sold (COGS)', amount: cogs.toFixed(2) },
        { metric: 'Gross Profit', amount: grossProfit.toFixed(2) },
        { metric: 'Operating Expenses', amount: operatingExpenses.toFixed(2) },
        { metric: 'Inventory Loss', amount: totalInventoryLoss.toFixed(2) },
        { metric: 'Net Profit', amount: netProfit.toFixed(2) }
      ];
    } else if (activeTab === 'stock') {
      title = 'Stock Valuation Summary';
      cols = [
        { header: 'Product Name', dataKey: 'name' },
        { header: 'In Stock Qty', dataKey: 'qty' },
        { header: 'Avg. Purch. Price', dataKey: 'price' },
        { header: 'Stock Value', dataKey: 'val' }
      ];
      rows = activeItems.map(i => ({ name: i.name, qty: `${i.currentStock} ${i.unit}`, price: i.purchasePrice.toFixed(2), val: (i.currentStock * i.purchasePrice).toFixed(2) }));
      summary = { 'Total Stock Value': `Rs. ${activeItems.reduce((s, i) => s + (i.currentStock * i.purchasePrice), 0).toFixed(2)}` };
    } else if (activeTab === 'sales_party') {
      title = 'Sales by Retailer';
      cols = [
        { header: 'Retailer Name', dataKey: 'name' },
        { header: 'Invoices', dataKey: 'invoices' },
        { header: 'Total Revenue', dataKey: 'revenue' }
      ];
      rows = salesByParty.map(p => ({ name: p.name, invoices: p.invoices, revenue: p.total.toFixed(2) }));
    } else if (activeTab === 'sales_item') {
      title = 'Sales by Item';
      cols = [
        { header: 'Item Name', dataKey: 'name' },
        { header: 'Qty Sold', dataKey: 'qty' },
        { header: 'Revenue', dataKey: 'revenue' }
      ];
      rows = salesByItem.map(i => ({ name: i.name, qty: i.quantity, revenue: i.revenue.toFixed(2) }));
    } else if (activeTab === 'outstanding') {
      title = 'Outstanding Report';
      cols = [
        { header: 'Party Name', dataKey: 'name' },
        { header: 'Type', dataKey: 'type' },
        { header: 'Balance', dataKey: 'balance' }
      ];
      rows = [
        ...receivables.map(r => ({ name: r.name, type: 'Customer (To Receive)', balance: Math.abs(r.currentBalance).toFixed(2) })),
        ...payables.map(p => ({ name: p.name, type: 'Vendor (To Pay)', balance: p.currentBalance.toFixed(2) }))
      ];
      summary = { 'Total Receivables': `Rs. ${totalReceivables.toFixed(2)}`, 'Total Payables': `Rs. ${totalPayables.toFixed(2)}` };
    }

    if (cols.length > 0) {
      downloadPDF(title, cols, rows, summary);
      addNotification('PDF Exported Successfully', 'success');
    } else {
      addNotification('PDF export not yet configured for this tab', 'warning');
    }
  };

  const handleExportCSV = () => {
    let title = '';
    let rows: Record<string, unknown>[] = [];

    if (activeTab === 'sales_party') {
      title = 'Sales_by_Retailer';
      rows = salesByParty.map(p => ({ Retailer: p.name, Invoices: p.invoices, Revenue: p.total.toFixed(2) }));
    } else if (activeTab === 'stock') {
      title = 'Stock_Valuation';
      rows = activeItems.map(i => ({ Item: i.name, Qty: i.currentStock, Unit: i.unit, Purch_Price: i.purchasePrice, Total_Value: (i.currentStock * i.purchasePrice) }));
    } else if (activeTab === 'sales_item') {
      title = 'Sales_by_Item';
      rows = salesByItem.map(i => ({ Item: i.name, Qty_Sold: i.quantity, Revenue: i.revenue.toFixed(2) }));
    } else {
       addNotification('CSV export not yet configured for this tab', 'warning');
       return;
    }

    downloadCSV(title, rows);
    addNotification('CSV Exported Successfully', 'success');
  };

  const handleSaveSnapshot = async () => {
    if (!profile?.currentBusinessId) return;
    try {
      const snapshotData = {
        businessId: profile.currentBusinessId,
        type: activeTab,
        name: `${activeTab.toUpperCase()} Report - ${format(new Date(), 'MMM dd yyyy')}`,
        dateRange: { start: startDate, end: endDate },
        filters: { partyId: filterPartyId, itemId: filterItemId },
        data: {
          sales, cogs, grossProfit, totalExpenses, operatingExpenses, totalInventoryLoss, netProfit,
          salesByParty: salesByParty.slice(0, 50), // Cap for snapshot size
          salesByItem: salesByItem.slice(0, 50),
          totalReceivables, totalPayables
        },
        createdBy: profile.id
      };
      
      const id = await saveSnapshot(snapshotData);
      addNotification('Report Snapshot Saved!', 'success');
      // Could open a modal with the share link, but we'll just notify
    } catch (e) {
      addNotification('Failed to save snapshot', 'error');
    }
  };

  // ---------------------------------------------------------------------------
  // RENDER HELPERS
  // ---------------------------------------------------------------------------

  const renderPagination = (totalItems: number) => {
    const totalPages = Math.ceil(totalItems / itemsPerPage);
    if (totalPages <= 1) return null;

    return (
      <div className="flex items-center justify-between p-4 border-t border-white/[0.04] bg-[#0a0a0a]">
        <span className="text-xs font-semibold text-zinc-500">
          Showing {(currentPage - 1) * itemsPerPage + 1} to {Math.min(currentPage * itemsPerPage, totalItems)} of {totalItems}
        </span>
        <div className="flex gap-2">
          <button 
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="p-1.5 rounded-lg bg-white/5 text-white disabled:opacity-50 hover:bg-white/10"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button 
            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
            className="p-1.5 rounded-lg bg-white/5 text-white disabled:opacity-50 hover:bg-white/10"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  const paginate = <T,>(array: T[]) => array.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-12 w-full pt-4">
      {/* HEADER & GLOBAL ACTIONS */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-heading font-semibold tracking-tight text-white leading-tight">Reports Center</h1>
          <p className="text-sm font-medium text-zinc-400 mt-1">Analytics, Compliance, and Insights.</p>
        </div>
        
        <div className="flex gap-2">
          <Link href="/reports/saved" className="flex items-center gap-2 bg-white/[0.02] border border-white/[0.04] text-white font-heading font-semibold px-4 py-2.5 rounded-xl hover:bg-white/[0.04] transition-all shadow-sm">
            <Bookmark className="h-4 w-4" /> Saved
          </Link>
          <button
            onClick={handleSaveSnapshot}
            className="flex items-center gap-2 bg-white/[0.02] border border-white/[0.04] text-[#00FFA3] font-heading font-semibold px-4 py-2.5 rounded-xl hover:bg-[#00FFA3]/10 transition-all shadow-sm"
          >
            <Save className="h-4 w-4" /> Snapshot
          </button>
          <div className="relative group">
             <button className="flex items-center gap-2 bg-brand-primary text-black font-heading font-semibold px-4 py-2.5 rounded-xl hover:bg-brand-primary/90 transition-all shadow-sm">
               <Download className="h-4 w-4" /> Export
             </button>
             <div className="absolute right-0 mt-2 w-48 bg-[#111] border border-white/10 rounded-xl shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50 overflow-hidden">
                <button onClick={handleExportPDF} className="w-full text-left px-4 py-3 text-sm font-semibold text-white hover:bg-white/5 border-b border-white/5">Export as PDF</button>
                <button onClick={handleExportCSV} className="w-full text-left px-4 py-3 text-sm font-semibold text-white hover:bg-white/5">Export as CSV</button>
             </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* LEFT SIDEBAR NAVIGATION */}
        <div className="w-full lg:w-56 shrink-0 bg-[#0A0A0A] rounded-2xl border border-white/[0.04] p-3 shadow-sm flex flex-col gap-6 sticky top-6">
          <div className="space-y-1">
            <h4 className="text-[9px] font-mono font-bold uppercase tracking-widest text-zinc-500 mb-3 px-3">Financial</h4>
            <button onClick={() => handleTabChange('pnl')} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${activeTab === 'pnl' ? 'bg-[#00FFA3]/10 text-[#00FFA3]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <TrendingUp className="h-4 w-4" /> Profit & Loss
            </button>
            <button onClick={() => handleTabChange('gst')} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${activeTab === 'gst' ? 'bg-[#00FFA3]/10 text-[#00FFA3]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <FileText className="h-4 w-4" /> GST (GSTR-3B)
            </button>
          </div>

          <div className="space-y-1">
            <h4 className="text-[9px] font-mono font-bold uppercase tracking-widest text-zinc-500 mb-3 px-3">Sales</h4>
            <button onClick={() => handleTabChange('sales_party')} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${activeTab === 'sales_party' ? 'bg-[#00FFA3]/10 text-[#00FFA3]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <Users className="h-4 w-4" /> Party Sales
            </button>
            <button onClick={() => handleTabChange('sales_item')} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${activeTab === 'sales_item' ? 'bg-[#00FFA3]/10 text-[#00FFA3]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <Package className="h-4 w-4" /> Item Sales
            </button>
          </div>

          <div className="space-y-1">
            <h4 className="text-[9px] font-mono font-bold uppercase tracking-widest text-zinc-500 mb-3 px-3">Inventory</h4>
            <button onClick={() => handleTabChange('stock')} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${activeTab === 'stock' ? 'bg-[#00FFA3]/10 text-[#00FFA3]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <PieChart className="h-4 w-4" /> Stock Summary
            </button>
            <button onClick={() => handleTabChange('dead_stock')} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${activeTab === 'dead_stock' ? 'bg-[#00FFA3]/10 text-[#00FFA3]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <TrendingUp className="h-4 w-4" /> Dead Stock
            </button>
          </div>

          <div className="space-y-1">
            <h4 className="text-[9px] font-mono font-bold uppercase tracking-widest text-zinc-500 mb-3 px-3">Parties</h4>
            <button onClick={() => handleTabChange('outstanding')} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${activeTab === 'outstanding' ? 'bg-[#00FFA3]/10 text-[#00FFA3]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <FileText className="h-4 w-4" /> Outstanding
            </button>
          </div>
        </div>

        {/* RIGHT CONTENT AREA */}
        <div className="flex-1 min-w-0 space-y-6">
          {/* COMPACT GLOBAL FILTERS */}
          <div className="bg-[#0A0A0A] p-3 rounded-xl border border-white/[0.04] shadow-sm flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <div className="flex items-center gap-2 pl-2">
              <Filter className="w-4 h-4 text-zinc-500" />
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">Filters</span>
            </div>
            
            <div className="flex flex-1 flex-wrap gap-3 w-full sm:w-auto">
              <div className="flex items-center gap-2 flex-1 sm:flex-none">
                <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="px-3 py-1.5 bg-[#111] border border-white/10 rounded-lg text-xs font-medium text-white focus:outline-none focus:border-brand-primary w-full sm:w-auto [color-scheme:dark]" />
                <span className="text-zinc-600 text-xs">-</span>
                <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="px-3 py-1.5 bg-[#111] border border-white/10 rounded-lg text-xs font-medium text-white focus:outline-none focus:border-brand-primary w-full sm:w-auto [color-scheme:dark]" />
              </div>
              <select value={filterPartyId} onChange={e => setFilterPartyId(e.target.value)} className="px-3 py-1.5 bg-[#111] border border-white/10 rounded-lg text-xs font-medium text-white focus:outline-none focus:border-brand-primary flex-1 sm:flex-none">
                 <option value="all">All Parties</option>
                 {parties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <select value={filterItemId} onChange={e => setFilterItemId(e.target.value)} className="px-3 py-1.5 bg-[#111] border border-white/10 rounded-lg text-xs font-medium text-white focus:outline-none focus:border-brand-primary flex-1 sm:flex-none">
                 <option value="all">All Items</option>
                 {items.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
            </div>
          </div>

          {isLoading ? (
            <div className="p-12 text-center text-slate-500 bg-[#111] rounded-2xl border border-white/10 font-medium tracking-wide">
              Loading report data...
            </div>
          ) : (
            <div className="grid gap-6">
          {activeTab === 'pnl' && (
            <div className="grid md:grid-cols-2 gap-6">
              <div className="bg-[#0A0A0A] p-8 rounded-2xl border border-white/[0.04] shadow-sm space-y-8">
                <div>
                  <h2 className="text-xl font-heading font-semibold text-white">Income Statement</h2>
                  <p className="text-[10px] font-mono font-semibold uppercase tracking-[0.2em] text-zinc-500 mt-1">Filtered Period</p>
                </div>
                <div className="space-y-4">
                  <div className="flex justify-between items-center py-2.5 border-b border-white/[0.04]">
                    <span className="text-zinc-400 font-medium text-sm">Total Sales Revenue</span>
                    <span className="font-semibold text-white text-base flex items-center"><span>₹</span><NumberFlow value={sales} format={{ maximumFractionDigits: 2 }} /></span>
                  </div>
                  <div className="flex justify-between items-center py-2.5 border-b border-white/[0.04]">
                    <span className="text-zinc-400 font-medium text-sm">Cost of Goods Sold (COGS)</span>
                    <span className="font-semibold text-white text-base flex items-center"><span>₹</span><NumberFlow value={cogs} format={{ maximumFractionDigits: 2 }} /></span>
                  </div>
                  <div className="flex justify-between items-center py-5 border-b border-white/[0.08]">
                    <span className="font-semibold text-white text-sm tracking-wider uppercase font-mono">Gross Profit</span>
                    <span className={`font-semibold text-xl flex items-center ${grossProfit >= 0 ? 'text-brand-primary' : 'text-red-500'}`}>
                      <span>₹</span><NumberFlow value={grossProfit} format={{ maximumFractionDigits: 2 }} />
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2.5 border-b border-white/[0.04]">
                    <span className="text-zinc-400 font-medium text-sm">Operating Expenses</span>
                    <span className="font-semibold text-white text-base flex items-center"><span>₹</span><NumberFlow value={operatingExpenses} format={{ maximumFractionDigits: 2 }} /></span>
                  </div>
                  {totalInventoryLoss > 0 && (
                    <div className="flex justify-between items-center py-2.5 border-b border-white/[0.04]">
                      <span className="text-red-400/80 font-medium text-sm">Inventory Loss (Damaged/Expired)</span>
                      <span className="font-semibold text-red-500 text-base flex items-center"><span>₹</span><NumberFlow value={totalInventoryLoss} format={{ maximumFractionDigits: 2 }} /></span>
                    </div>
                  )}
                  <div className="flex justify-between items-center py-5">
                    <span className="font-black text-white text-lg tracking-wider uppercase font-mono">Net Profit</span>
                    <span className={`font-black text-3xl flex items-center ${netProfit >= 0 ? 'text-[#00FFA3]' : 'text-red-500'}`}>
                      <span>₹</span><NumberFlow value={netProfit} format={{ maximumFractionDigits: 2 }} />
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-[#111] p-6 rounded-2xl border border-white/10 shadow-sm">
                <h2 className="text-lg font-bold text-white mb-6">P&L Overview</h2>
                <div className="h-[300px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#333" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 12, fontWeight: 'bold'}} />
                      <YAxis axisLine={false} tickLine={false} tickFormatter={(val) => `₹${val}`} tick={{fill: '#94a3b8', fontSize: 12, fontWeight: 'bold'}} />
                      <Tooltip formatter={(value) => `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`} cursor={{ fill: 'rgba(255,255,255,0.05)' }} contentStyle={{backgroundColor: '#111', borderColor: 'rgba(255,255,255,0.1)', color: '#fff', borderRadius: '12px', fontWeight: 'bold'}} />
                      <Bar dataKey="amount" radius={[4, 4, 0, 0]} maxBarSize={60} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'gst' && (
            <div className="bg-[#0A0A0A] p-6 rounded-2xl border border-white/[0.04] shadow-sm space-y-6 max-w-3xl">
              <div>
                <h2 className="text-xl font-heading font-semibold text-white">GSTR-3B Summary Estimate</h2>
                <p className="text-[10px] uppercase font-mono font-semibold tracking-[0.2em] text-zinc-500 mt-1">Filtered Period</p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="p-6 bg-blue-500/10 border border-blue-500/20 rounded-2xl">
                  <p className="text-[9px] text-blue-400 font-mono font-semibold uppercase tracking-[0.2em]">Outward Supplies (Sales)</p>
                  <p className="text-2xl font-semibold text-blue-500 mt-2 flex items-center"><span>₹</span><NumberFlow value={sales} format={{ maximumFractionDigits: 2 }} /></p>
                  <p className="text-[11px] font-semibold text-blue-400/80 mt-3 flex gap-1">Output Tax: <span>₹</span><NumberFlow value={outputGST} format={{ maximumFractionDigits: 2 }}/></p>
                </div>
                <div className="p-6 bg-orange-500/10 border border-orange-500/20 rounded-2xl">
                  <p className="text-[9px] text-orange-400 font-mono font-semibold uppercase tracking-[0.2em]">Inward Supplies (Purchases)</p>
                  <p className="text-2xl font-semibold text-orange-500 mt-2 flex items-center"><span>₹</span><NumberFlow value={filteredTx.filter(t => t.type === 'purchase_invoice').reduce((sum, t) => sum + t.subTotal, 0)} format={{ maximumFractionDigits: 2 }} /></p>
                  <p className="text-[11px] font-semibold text-orange-400/80 mt-3 flex gap-1">ITC Base: <span>₹</span><NumberFlow value={inputGST} format={{ maximumFractionDigits: 2 }}/></p>
                </div>
              </div>

              <div className={`p-6 rounded-2xl border flex justify-between items-center ${gstLiability > 0 ? 'bg-orange-500/10 border-orange-500/20' : 'bg-brand-primary/10 border-brand-primary/20'}`}>
                <div>
                  <p className={`text-[9px] font-mono font-semibold uppercase tracking-[0.2em] ${gstLiability > 0 ? 'text-orange-400' : 'text-brand-primary'}`}>
                    {gstLiability > 0 ? 'Net GST Payable' : 'Net ITC Available'}
                  </p>
                  <p className={`text-2xl font-semibold mt-2 flex items-center ${gstLiability > 0 ? 'text-orange-500' : 'text-brand-primary'}`}>
                    <span>₹</span><NumberFlow value={Math.abs(gstLiability)} format={{ maximumFractionDigits: 2 }} />
                  </p>
                </div>
                <FileText className={`h-8 w-8 opacity-50 ${gstLiability > 0 ? 'text-orange-500' : 'text-brand-primary'}`} />
              </div>
            </div>
          )}

          {activeTab === 'stock' && (
            <div className="bg-[#0A0A0A] rounded-2xl border border-white/[0.04] shadow-sm overflow-hidden">
              <div className="p-6 flex justify-between items-end border-b border-white/[0.04]">
                <div>
                  <h2 className="text-xl font-heading font-semibold text-white">Stock Valuation Summary</h2>
                  <p className="text-[10px] font-mono font-semibold uppercase tracking-[0.2em] text-zinc-500 mt-1">Real-time inventory worth</p>
                </div>
                <div className="text-right flex flex-col justify-end">
                  <p className="text-[9px] uppercase tracking-[0.2em] font-mono font-semibold text-zinc-500">Total Valuation</p>
                  <p className="text-2xl font-semibold text-brand-primary flex items-center justify-end mt-1">
                    <span>₹</span><NumberFlow value={activeItems.reduce((sum, i) => sum + (i.currentStock * i.purchasePrice), 0)} format={{ maximumFractionDigits: 2 }} />
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left font-medium">
                  <thead className="bg-[#111] text-[9px] uppercase font-mono font-semibold tracking-[0.2em] text-zinc-500 border-b border-white/[0.04]">
                    <tr>
                      <th className="px-6 py-4">Product Name</th>
                      <th className="px-6 py-4 text-right">In Stock Qty</th>
                      <th className="px-6 py-4 text-right">Avg. Purchase Price</th>
                      <th className="px-6 py-4 text-right">Stock Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {paginate(activeItems).map((item) => (
                      <tr key={item.id} className="hover:bg-white/[0.02] transition-colors group">
                        <td className="px-6 py-4 font-semibold text-white text-sm">{item.name}</td>
                        <td className={`px-6 py-4 text-right font-semibold text-sm ${item.currentStock <= 0 ? 'text-red-500' : 'text-white'}`}>
                          <NumberFlow value={item.currentStock} /> {item.unit}
                        </td>
                        <td className="px-6 py-4 text-right text-zinc-300 font-semibold text-sm flex justify-end items-center"><span>₹</span><NumberFlow value={item.purchasePrice} format={{ maximumFractionDigits: 2 }} /></td>
                        <td className="px-6 py-4 text-right font-semibold text-brand-primary text-sm">
                          <div className="flex justify-end items-center"><span>₹</span><NumberFlow value={(item.currentStock * item.purchasePrice)} format={{ maximumFractionDigits: 2 }} /></div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {renderPagination(activeItems.length)}
            </div>
          )}

          {activeTab === 'sales_party' && (
            <div className="bg-[#0A0A0A] rounded-2xl border border-white/[0.04] shadow-sm overflow-hidden">
              <div className="p-6 flex justify-between items-end border-b border-white/[0.04]">
                <div>
                  <h2 className="text-xl font-heading font-semibold text-white">Sales by Retailer</h2>
                </div>
                <div className="text-right flex flex-col justify-end">
                  <p className="text-[9px] text-zinc-500 font-mono uppercase font-semibold tracking-[0.2em]">Total B2B Sales</p>
                  <p className="text-2xl font-semibold text-blue-500 flex items-center justify-end mt-1">
                    <span>₹</span><NumberFlow value={sales} format={{ maximumFractionDigits: 2 }} />
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left font-medium">
                  <thead className="bg-[#111] text-[9px] uppercase font-mono font-semibold tracking-[0.2em] text-zinc-500 border-b border-white/[0.04]">
                    <tr>
                      <th className="px-6 py-4">Retailer Name</th>
                      <th className="px-6 py-4 text-center">Invoices count</th>
                      <th className="px-6 py-4 text-right">Total Revenue Generated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {salesByParty.length === 0 ? (
                      <tr><td colSpan={3} className="px-6 py-8 text-center text-[11px] font-mono tracking-widest font-semibold uppercase text-zinc-500">No B2B sales data for this period.</td></tr>
                    ) : (
                      paginate(salesByParty).map((party, idx) => (
                        <tr key={idx} className="hover:bg-white/[0.02] transition-colors group">
                          <td className="px-6 py-4 font-semibold text-white text-sm">{party.name}</td>
                          <td className="px-6 py-4 text-center text-zinc-400 font-semibold text-sm">
                            <NumberFlow value={party.invoices} />
                          </td>
                          <td className="px-6 py-4 text-right font-semibold text-white text-sm">
                            <div className="flex items-center justify-end"><span>₹</span><NumberFlow value={party.total} format={{ maximumFractionDigits: 2 }} /></div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {renderPagination(salesByParty.length)}
            </div>
          )}

          {activeTab === 'sales_item' && (
            <div className="bg-[#0A0A0A] rounded-2xl border border-white/[0.04] shadow-sm overflow-hidden">
              <div className="p-6 border-b border-white/[0.04]">
                 <h2 className="text-xl font-heading font-semibold text-white">Sales by Item</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left font-medium">
                  <thead className="bg-[#111] text-[9px] uppercase font-mono font-semibold tracking-[0.2em] text-zinc-500 border-b border-white/[0.04]">
                    <tr>
                      <th className="px-6 py-4">Item Name</th>
                      <th className="px-6 py-4 text-center">Quantity Sold</th>
                      <th className="px-6 py-4 text-right">Revenue Generated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {salesByItem.length === 0 ? (
                      <tr><td colSpan={3} className="px-6 py-8 text-center text-[11px] font-mono tracking-widest font-semibold uppercase text-zinc-500">No item sales data for this period.</td></tr>
                    ) : (
                      paginate(salesByItem).map((item, idx) => (
                        <tr key={idx} className="hover:bg-white/[0.02] transition-colors group">
                          <td className="px-6 py-4 font-semibold text-white text-sm">{item.name}</td>
                          <td className="px-6 py-4 text-center text-zinc-400 font-semibold text-sm">
                            <NumberFlow value={item.quantity} />
                          </td>
                          <td className="px-6 py-4 text-right font-semibold text-white text-sm">
                            <div className="flex items-center justify-end"><span>₹</span><NumberFlow value={item.revenue} format={{ maximumFractionDigits: 2 }} /></div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {renderPagination(salesByItem.length)}
            </div>
          )}

          {activeTab === 'outstanding' && (
            <div className="bg-[#0A0A0A] p-6 rounded-2xl border border-white/[0.04] shadow-sm space-y-8">
              <div className="flex justify-between items-end mb-2 border-b border-white/[0.04] pb-4">
                <div>
                  <h2 className="text-xl font-heading font-semibold text-white">Outstanding Summary</h2>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="p-6 bg-blue-500/10 border border-blue-500/20 rounded-2xl">
                  <p className="text-[9px] text-blue-400 font-mono font-semibold tracking-[0.2em] uppercase">Total Receivables</p>
                  <p className="text-2xl font-semibold text-blue-500 mt-2 flex items-center"><span>₹</span><NumberFlow value={totalReceivables} format={{ maximumFractionDigits: 2 }} /></p>
                </div>
                <div className="p-6 bg-orange-500/10 border border-orange-500/20 rounded-2xl">
                  <p className="text-[9px] text-orange-400 font-mono font-semibold tracking-[0.2em] uppercase">Total Payables</p>
                  <p className="text-2xl font-semibold text-orange-500 mt-2 flex items-center"><span>₹</span><NumberFlow value={totalPayables} format={{ maximumFractionDigits: 2 }} /></p>
                </div>
              </div>
              
              {/* Pagination for outstanding could be added here if needed, but keeping it top 5 for overview is usually better */}
              <div className="grid md:grid-cols-2 gap-8 pt-4">
                <div className="bg-white/[0.02] p-5 rounded-2xl border border-white/[0.04]">
                  <h3 className="font-semibold text-white mb-4 border-b border-white/[0.04] pb-3 text-sm">Top Debtors (To Receive)</h3>
                  <div className="space-y-4">
                    {receivables.slice(0, 5).map(p => (
                        <div key={p.id} className="flex justify-between items-center text-sm">
                          <span className="font-semibold text-zinc-300">{p.name}</span>
                          <div className="flex items-center gap-3">
                            <span className="font-semibold text-blue-500 flex items-center"><span>₹</span><NumberFlow value={Math.abs(p.currentBalance)} format={{ maximumFractionDigits: 2 }} /></span>
                            {p.phone && (
                              <button
                                onClick={() => sendWhatsAppReminder(p.name, p.phone!, Math.abs(p.currentBalance))}
                                className="text-zinc-500 hover:text-[#00FFA3] transition-colors"
                                title={`Send WhatsApp Reminder to ${p.phone}`}
                              >
                                <MessageCircle className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    {receivables.length === 0 && <div className="text-[11px] font-mono font-semibold tracking-widest uppercase text-zinc-500 italic">No outstanding receivables.</div>}
                  </div>
                </div>
                <div className="bg-white/[0.02] p-5 rounded-2xl border border-white/[0.04]">
                  <h3 className="font-semibold text-white mb-4 border-b border-white/[0.04] pb-3 text-sm">Top Creditors (To Pay)</h3>
                  <div className="space-y-4">
                    {payables.slice(0, 5).map(p => (
                        <div key={p.id} className="flex justify-between items-center text-sm">
                          <span className="font-semibold text-zinc-300">{p.name}</span>
                          <span className="font-semibold text-orange-500 flex items-center"><span>₹</span><NumberFlow value={p.currentBalance} format={{ maximumFractionDigits: 2 }} /></span>
                        </div>
                      ))}
                    {payables.length === 0 && <div className="text-[11px] font-mono font-semibold tracking-widest uppercase text-zinc-500 italic">No outstanding payables.</div>}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'dead_stock' && (
            <div className="bg-[#0A0A0A] rounded-2xl border border-white/[0.04] shadow-sm overflow-hidden">
              <div className="p-6 flex justify-between items-end border-b border-white/[0.04]">
                <div>
                  <h2 className="text-xl font-heading font-semibold text-white">Dead Stock Report</h2>
                  <p className="text-[10px] font-mono font-semibold uppercase tracking-[0.2em] text-zinc-500 mt-1">Items with &gt;0 stock but no sales in the last 30 days.</p>
                </div>
                <div className="text-right flex flex-col justify-end">
                  <p className="text-[9px] uppercase font-mono font-semibold tracking-[0.2em] text-zinc-500">Capital Blocked</p>
                  <p className="text-2xl font-semibold text-red-500 flex items-center justify-end mt-1">
                    <span>₹</span><NumberFlow value={deadStockValue} format={{ maximumFractionDigits: 2 }} />
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left font-medium">
                  <thead className="bg-[#111] text-[9px] uppercase font-mono font-semibold tracking-[0.2em] text-zinc-500 border-b border-white/[0.04]">
                    <tr>
                      <th className="px-6 py-4">Product Name</th>
                      <th className="px-6 py-4 text-right">In Stock Qty</th>
                      <th className="px-6 py-4 text-right">Purchase Price</th>
                      <th className="px-6 py-4 text-right">Blocked Capital</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {deadStockItems.length === 0 ? (
                      <tr><td colSpan={4} className="px-6 py-8 text-center font-semibold text-[11px] font-mono tracking-widest uppercase text-zinc-500">No dead stock found. Great inventory management!</td></tr>
                    ) : (
                      paginate(deadStockItems).map((item) => (
                        <tr key={item.id} className="hover:bg-white/[0.02] transition-colors group">
                          <td className="px-6 py-4 font-semibold text-white text-sm">{item.name}</td>
                          <td className="px-6 py-4 text-right text-orange-500 font-semibold text-sm">
                            <NumberFlow value={item.currentStock} /> {item.unit}
                          </td>
                          <td className="px-6 py-4 text-right text-zinc-400 font-semibold text-sm flex items-center justify-end"><span>₹</span><NumberFlow value={item.purchasePrice} format={{ maximumFractionDigits: 2 }} /></td>
                          <td className="px-6 py-4 text-right font-semibold text-red-500 text-sm">
                            <div className="flex items-center justify-end"><span>₹</span><NumberFlow value={(item.currentStock * item.purchasePrice)} format={{ maximumFractionDigits: 2 }} /></div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {renderPagination(deadStockItems.length)}
            </div>
          )}
        </div>
      )}
        </div>
      </div>
    </div>
  );
}
