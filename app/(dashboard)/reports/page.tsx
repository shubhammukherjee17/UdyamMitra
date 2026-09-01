'use client';

import { useState, useMemo, useEffect } from 'react';
import NumberFlow from '@number-flow/react';
import { useTransactionStore } from '@/store/useTransactionStore';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useExpenseStore } from '@/store/useExpenseStore';
import { useReportStore } from '@/store/useReportStore';
import { useBankStore } from '@/store/useBankStore';
import { useNotificationStore } from '@/store/useNotificationStore';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import {
  Download, FileText, PieChart, TrendingUp, Users, Package, Filter, Save,
  ChevronLeft, ChevronRight, Bookmark, MessageCircle, Scale, ArrowUpRight, ArrowDownRight,
  Clock, Layers, FileSpreadsheet, FileCode, AlertCircle, CheckCircle2,
  RefreshCw
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import Link from 'next/link';
import { format, parseISO, startOfMonth, endOfMonth, differenceInDays } from 'date-fns';
import { downloadPDF, downloadCSV, downloadXLSX, downloadJSON, ExportColumn } from '@/utils/export';
import { sendWhatsAppReminder } from '@/utils/whatsapp';

type ReportTab =
  | 'pnl'
  | 'balance_sheet'
  | 'cash_flow'
  | 'gst'
  | 'sales_register'
  | 'purchase_register'
  | 'party_ledger'
  | 'receivables_aging'
  | 'payables_aging'
  | 'day_book'
  | 'expense_category'
  | 'tax_summary'
  | 'stock'
  | 'dead_stock'
  | 'sales_party'
  | 'sales_item';

export default function ReportsPage() {
  const { profile } = useAuth();
  const { transactions, isLoading: txLoading } = useTransactionStore();
  const { items, parties, isLoading: itemsLoading } = useMasterDataStore();
  const { expenses, isLoading: expLoading, setBusinessId: setExpBusinessId } = useExpenseStore();
  const { accounts, setBusinessId: setBankBusinessId } = useBankStore();
  const { saveSnapshot, setBusinessId: setReportBusinessId } = useReportStore();
  const { addNotification } = useNotificationStore();

  const [activeTab, setActiveTab] = useState<ReportTab>('pnl');

  // Draft Date & Filter Inputs (User modifies these)
  const defaultStart = format(startOfMonth(new Date()), 'yyyy-MM-dd');
  const defaultEnd = format(endOfMonth(new Date()), 'yyyy-MM-dd');
  
  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(defaultEnd);
  const [filterPartyId, setFilterPartyId] = useState('all');
  const [filterItemId, setFilterItemId] = useState('all');

  // Applied Filter State (Calculations run ONLY on these after clicking Apply)
  const [appliedStartDate, setAppliedStartDate] = useState(defaultStart);
  const [appliedEndDate, setAppliedEndDate] = useState(defaultEnd);
  const [appliedPartyId, setAppliedPartyId] = useState('all');
  const [appliedItemId, setAppliedItemId] = useState('all');

  const [selectedLedgerPartyId, setSelectedLedgerPartyId] = useState<string>('');

  const isFilterDirty = startDate !== appliedStartDate || endDate !== appliedEndDate || filterPartyId !== appliedPartyId || filterItemId !== appliedItemId;

  const handleApplyFilters = () => {
    setAppliedStartDate(startDate);
    setAppliedEndDate(endDate);
    setAppliedPartyId(filterPartyId);
    setAppliedItemId(filterItemId);
    setCurrentPage(1);
    addNotification(`Filters Applied for ${startDate} to ${endDate}`, 'success');
  };


  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 12;

  useEffect(() => {
    if (profile?.currentBusinessId) {
      setExpBusinessId(profile.currentBusinessId);
      setReportBusinessId(profile.currentBusinessId);
      setBankBusinessId(profile.currentBusinessId);
    }
  }, [profile, setExpBusinessId, setReportBusinessId, setBankBusinessId]);

  useEffect(() => {
    if (parties.length > 0 && !selectedLedgerPartyId) {
      setSelectedLedgerPartyId(parties[0].id);
    }
  }, [parties, selectedLedgerPartyId]);

  const handleTabChange = (tab: ReportTab) => {
    setActiveTab(tab);
    setCurrentPage(1);
  };

  const isLoading = txLoading || itemsLoading || expLoading;

  // ---------------------------------------------------------------------------
  // DATA FILTERING
  // ---------------------------------------------------------------------------

  const filteredTx = useMemo(() => {
    const start = parseISO(appliedStartDate);
    const end = parseISO(appliedEndDate);
    end.setHours(23, 59, 59, 999);

    return transactions.filter(t => {
      try {
        const date = parseISO(t.date);
        const inDateRange = date >= start && date <= end;
        const matchesParty = appliedPartyId === 'all' || t.partyId === appliedPartyId;
        const matchesItem = appliedItemId === 'all' || t.items.some(i => i.itemId === appliedItemId);
        return inDateRange && matchesParty && matchesItem;
      } catch {
        return false;
      }
    });
  }, [transactions, appliedStartDate, appliedEndDate, appliedPartyId, appliedItemId]);

  const filteredExpenses = useMemo(() => {
    const start = parseISO(appliedStartDate);
    const end = parseISO(appliedEndDate);
    end.setHours(23, 59, 59, 999);

    return expenses.filter(e => {
      try {
        const date = parseISO(e.date);
        const inDateRange = date >= start && date <= end;
        const matchesParty = appliedPartyId === 'all' || e.partyId === appliedPartyId;
        return inDateRange && matchesParty;
      } catch {
        return false;
      }
    });
  }, [expenses, appliedStartDate, appliedEndDate, appliedPartyId]);

  // Previous Period Filtering for Comparative P&L
  const previousPeriodTx = useMemo(() => {
    const start = parseISO(appliedStartDate);
    const end = parseISO(appliedEndDate);
    const durationMs = end.getTime() - start.getTime();
    const prevStart = new Date(start.getTime() - durationMs);
    const prevEnd = new Date(start.getTime() - 1);

    return transactions.filter(t => {
      try {
        const date = parseISO(t.date);
        return date >= prevStart && date <= prevEnd;
      } catch {
        return false;
      }
    });
  }, [transactions, appliedStartDate, appliedEndDate]);

  // ---------------------------------------------------------------------------
  // REPORT CALCULATIONS
  // ---------------------------------------------------------------------------

  // 1. P&L Calc
  const salesTx = filteredTx.filter(t => t.type === 'sale_invoice');
  const purchaseTx = filteredTx.filter(t => t.type === 'purchase_invoice');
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

  // Previous P&L for comparison
  const prevSalesTx = previousPeriodTx.filter(t => t.type === 'sale_invoice');
  const prevSales = prevSalesTx.reduce((sum, t) => sum + t.subTotal, 0);
  const prevNetProfit = prevSales - prevSalesTx.reduce((sum, tx) => sum + tx.items.reduce((ic, i) => ic + (i.quantity * (i.purchasePrice || 0)), 0), 0);

  // 2. Balance Sheet Calc
  let activeParties = parties;
  if (appliedPartyId !== 'all') {
    activeParties = parties.filter(p => p.id === appliedPartyId);
  }

  const totalBankCashBalance = accounts.reduce((sum, a) => sum + a.currentBalance, 0);
  const totalStockValuation = items.filter(i => i.type === 'product').reduce((sum, i) => sum + (i.currentStock * i.purchasePrice), 0);
  const totalReceivables = activeParties.filter(p => p.type === 'customer' && p.currentBalance < 0).reduce((sum, p) => sum + Math.abs(p.currentBalance), 0);
  const totalPayables = activeParties.filter(p => p.type === 'vendor' && p.currentBalance > 0).reduce((sum, p) => sum + p.currentBalance, 0);
  const outputGST = salesTx.reduce((sum, t) => sum + t.taxAmountTotal, 0);
  const inputGST = purchaseTx.reduce((sum, t) => sum + t.taxAmountTotal, 0);
  const netGSTLiability = Math.max(0, outputGST - inputGST);

  const totalAssets = totalBankCashBalance + totalStockValuation + totalReceivables;
  const totalLiabilities = totalPayables + netGSTLiability;
  const ownerEquity = totalAssets - totalLiabilities;

  // 3. Cash Flow Calc
  const cashInflows = filteredTx.filter(t => t.type === 'payment_in').reduce((sum, t) => sum + t.grandTotal, 0) + salesTx.reduce((sum, t) => sum + t.amountPaid, 0);
  const cashOutflows = filteredTx.filter(t => t.type === 'payment_out').reduce((sum, t) => sum + t.grandTotal, 0) + purchaseTx.reduce((sum, t) => sum + t.amountPaid, 0) + totalExpenses;
  const netCashFlow = cashInflows - cashOutflows;

  // 4. Receivables & Payables Aging Breakdown
  const now = new Date();
  const getAgingDays = (txDateStr: string) => differenceInDays(now, parseISO(txDateStr));

  const receivablesAging = useMemo(() => {
    const debtors = activeParties.filter(p => p.type === 'customer' && p.currentBalance < 0);
    return debtors.map(party => {
      const partyInvoices = transactions.filter(t => t.partyId === party.id && t.type === 'sale_invoice' && t.status !== 'paid');
      let d0_30 = 0, d30_60 = 0, d60_90 = 0, d90_plus = 0;
      partyInvoices.forEach(inv => {
        const age = getAgingDays(inv.date);
        const unpaid = inv.grandTotal - inv.amountPaid;
        if (age <= 30) d0_30 += unpaid;
        else if (age <= 60) d30_60 += unpaid;
        else if (age <= 90) d60_90 += unpaid;
        else d90_plus += unpaid;
      });
      const totalOutstanding = Math.abs(party.currentBalance);
      const accounted = d0_30 + d30_60 + d60_90 + d90_plus;
      if (accounted < totalOutstanding && d0_30 === 0) d0_30 = totalOutstanding;

      return { party, totalOutstanding, d0_30, d30_60, d60_90, d90_plus };
    }).sort((a, b) => b.totalOutstanding - a.totalOutstanding);
  }, [activeParties, transactions]);

  const payablesAging = useMemo(() => {
    const creditors = activeParties.filter(p => p.type === 'vendor' && p.currentBalance > 0);
    return creditors.map(party => {
      const partyBills = transactions.filter(t => t.partyId === party.id && t.type === 'purchase_invoice' && t.status !== 'paid');
      let d0_30 = 0, d30_60 = 0, d60_90 = 0, d90_plus = 0;
      partyBills.forEach(bill => {
        const age = getAgingDays(bill.date);
        const unpaid = bill.grandTotal - bill.amountPaid;
        if (age <= 30) d0_30 += unpaid;
        else if (age <= 60) d30_60 += unpaid;
        else if (age <= 90) d60_90 += unpaid;
        else d90_plus += unpaid;
      });
      const totalOutstanding = party.currentBalance;
      if (d0_30 === 0 && d30_60 === 0 && d60_90 === 0 && d90_plus === 0) d0_30 = totalOutstanding;

      return { party, totalOutstanding, d0_30, d30_60, d60_90, d90_plus };
    }).sort((a, b) => b.totalOutstanding - a.totalOutstanding);
  }, [activeParties, transactions]);

  // 5. Party Ledger Calculation
  const selectedLedgerParty = useMemo(() => parties.find(p => p.id === selectedLedgerPartyId), [parties, selectedLedgerPartyId]);
  const partyLedgerEntries = useMemo(() => {
    if (!selectedLedgerPartyId) return [];
    const partyTx = filteredTx.filter(t => t.partyId === selectedLedgerPartyId);
    let runningBalance = selectedLedgerParty?.openingBalance || 0;

    return partyTx.sort((a, b) => parseISO(a.date).getTime() - parseISO(b.date).getTime()).map(t => {
      let debit = 0;
      let credit = 0;
      if (t.type === 'sale_invoice') debit = t.grandTotal;
      else if (t.type === 'payment_in') credit = t.grandTotal;
      else if (t.type === 'purchase_invoice') credit = t.grandTotal;
      else if (t.type === 'payment_out') debit = t.grandTotal;

      runningBalance = runningBalance + debit - credit;
      return { ...t, debit, credit, runningBalance };
    });
  }, [filteredTx, selectedLedgerPartyId, selectedLedgerParty]);

  // 6. Day Book Entries
  const dayBookEntries = useMemo(() => {
    const txRows = filteredTx.map(t => ({
      id: t.id,
      date: t.date,
      type: t.type.replace('_', ' ').toUpperCase(),
      ref: t.number,
      party: t.partyName,
      amount: t.grandTotal,
      mode: t.type.includes('payment') ? 'Cash/Bank' : 'Credit/Bill'
    }));
    const expRows = filteredExpenses.map(e => ({
      id: e.id,
      date: e.date,
      type: 'EXPENSE',
      ref: e.categoryName,
      party: e.notes || 'General Expense',
      amount: e.amount,
      mode: e.paymentMethod
    }));
    return [...txRows, ...expRows].sort((a, b) => parseISO(b.date).getTime() - parseISO(a.date).getTime());
  }, [filteredTx, filteredExpenses]);

  // 7. Expense Category Breakdown
  const expenseCategoryBreakdown = useMemo(() => {
    const breakdown: Record<string, number> = {};
    filteredExpenses.forEach(e => {
      const cat = e.categoryName || 'Uncategorized';
      breakdown[cat] = (breakdown[cat] || 0) + e.amount;
    });
    const total = Object.values(breakdown).reduce((s, v) => s + v, 0);
    return Object.entries(breakdown).map(([category, amount]) => ({
      category,
      amount,
      percentage: total > 0 ? ((amount / total) * 100).toFixed(1) : '0'
    })).sort((a, b) => b.amount - a.amount);
  }, [filteredExpenses]);

  // 8. Tax Breakdown by GST Rate
  const taxSummaryByRate = useMemo(() => {
    const rates: Record<number, { outputTaxable: number, outputTax: number, inputTaxable: number, inputTax: number }> = {
      0: { outputTaxable: 0, outputTax: 0, inputTaxable: 0, inputTax: 0 },
      5: { outputTaxable: 0, outputTax: 0, inputTaxable: 0, inputTax: 0 },
      12: { outputTaxable: 0, outputTax: 0, inputTaxable: 0, inputTax: 0 },
      18: { outputTaxable: 0, outputTax: 0, inputTaxable: 0, inputTax: 0 },
      28: { outputTaxable: 0, outputTax: 0, inputTaxable: 0, inputTax: 0 },
    };

    salesTx.forEach(tx => {
      tx.items.forEach(item => {
        const rate = item.taxRate || 0;
        if (!rates[rate]) rates[rate] = { outputTaxable: 0, outputTax: 0, inputTaxable: 0, inputTax: 0 };
        rates[rate].outputTaxable += item.netAmount;
        rates[rate].outputTax += item.taxAmount;
      });
    });

    purchaseTx.forEach(tx => {
      tx.items.forEach(item => {
        const rate = item.taxRate || 0;
        if (!rates[rate]) rates[rate] = { outputTaxable: 0, outputTax: 0, inputTaxable: 0, inputTax: 0 };
        rates[rate].inputTaxable += item.netAmount;
        rates[rate].inputTax += item.taxAmount;
      });
    });

    return Object.entries(rates).map(([rate, vals]) => ({
      rate: Number(rate),
      ...vals
    }));
  }, [salesTx, purchaseTx]);

  // Dead Stock & Item/Party Sales Calcs
  const deadStockItems = useMemo(() => {
    let activeItems = items.filter(i => i.type === 'product');
    if (filterItemId !== 'all') activeItems = activeItems.filter(i => i.id === filterItemId);
    return activeItems.filter(item => {
      if (item.currentStock <= 0) return false;
      const lastSale = transactions.find(t => t.type === 'sale_invoice' && t.items.some(i => i.itemId === item.id));
      if (!lastSale) return true;
      return differenceInDays(now, parseISO(lastSale.date)) > 30;
    }).sort((a, b) => (b.currentStock * b.purchasePrice) - (a.currentStock * a.purchasePrice));
  }, [items, filterItemId, transactions]);

  const salesByParty = useMemo(() => {
    const raw: Record<string, { name: string, total: number, invoices: number }> = {};
    salesTx.forEach(tx => {
      if (tx.partyId) {
        if (!raw[tx.partyId]) {
          const pName = parties.find(p => p.id === tx.partyId)?.name || 'Unknown';
          raw[tx.partyId] = { name: pName, total: 0, invoices: 0 };
        }
        raw[tx.partyId].total += tx.grandTotal;
        raw[tx.partyId].invoices += 1;
      }
    });
    return Object.values(raw).sort((a, b) => b.total - a.total);
  }, [salesTx, parties]);

  const salesByItem = useMemo(() => {
    const raw: Record<string, { name: string, quantity: number, revenue: number }> = {};
    salesTx.forEach(tx => {
      tx.items.forEach(line => {
        if (filterItemId !== 'all' && line.itemId !== filterItemId) return;
        if (!raw[line.itemId]) {
          const iName = items.find(i => i.id === line.itemId)?.name || 'Unknown Item';
          raw[line.itemId] = { name: iName, quantity: 0, revenue: 0 };
        }
        raw[line.itemId].quantity += line.quantity;
        raw[line.itemId].revenue += line.totalAmount;
      });
    });
    return Object.values(raw).sort((a, b) => b.revenue - a.revenue);
  }, [salesTx, items, filterItemId]);

  // Chart Data
  const pnlChartData = [
    { name: 'Sales', amount: sales, fill: '#3b82f6' },
    { name: 'COGS', amount: cogs, fill: '#ef4444' },
    { name: 'Expenses', amount: totalExpenses, fill: '#eab308' },
    { name: 'Net Profit', amount: netProfit, fill: netProfit >= 0 ? '#33D17A' : '#f97316' }
  ];

  // ---------------------------------------------------------------------------
  // EXPORTS & SNAPSHOTS
  // ---------------------------------------------------------------------------

  const handleExportPDF = () => {
    let title = `${activeTab.toUpperCase().replace('_', ' ')} Report`;
    let cols: ExportColumn[] = [];
    let rows: Record<string, unknown>[] = [];
    let summary: Record<string, string | number> = {};

    if (activeTab === 'pnl') {
      title = 'Profit & Loss Statement';
      summary = { 'Total Revenue': `Rs. ${sales.toFixed(2)}`, 'COGS': `Rs. ${cogs.toFixed(2)}`, 'Gross Profit': `Rs. ${grossProfit.toFixed(2)}`, 'Expenses': `Rs. ${totalExpenses.toFixed(2)}`, 'Net Profit': `Rs. ${netProfit.toFixed(2)}` };
      cols = [{ header: 'Financial Metric', dataKey: 'metric' }, { header: 'Amount (Rs)', dataKey: 'amount' }];
      rows = [
        { metric: 'Sales Revenue', amount: sales.toFixed(2) },
        { metric: 'Cost of Goods Sold (COGS)', amount: cogs.toFixed(2) },
        { metric: 'Gross Profit', amount: grossProfit.toFixed(2) },
        { metric: 'Operating Expenses', amount: operatingExpenses.toFixed(2) },
        { metric: 'Inventory Loss', amount: totalInventoryLoss.toFixed(2) },
        { metric: 'Net Profit', amount: netProfit.toFixed(2) }
      ];
    } else if (activeTab === 'balance_sheet') {
      title = 'Balance Sheet Statement';
      summary = { 'Total Assets': `Rs. ${totalAssets.toFixed(2)}`, 'Total Liabilities': `Rs. ${totalLiabilities.toFixed(2)}`, 'Owner Equity': `Rs. ${ownerEquity.toFixed(2)}` };
      cols = [{ header: 'Asset / Liability Item', dataKey: 'item' }, { header: 'Category', dataKey: 'category' }, { header: 'Value (Rs)', dataKey: 'val' }];
      rows = [
        { item: 'Cash & Bank Balances', category: 'Current Asset', val: totalBankCashBalance.toFixed(2) },
        { item: 'Inventory Valuation', category: 'Current Asset', val: totalStockValuation.toFixed(2) },
        { item: 'Accounts Receivable', category: 'Current Asset', val: totalReceivables.toFixed(2) },
        { item: 'Accounts Payable', category: 'Current Liability', val: totalPayables.toFixed(2) },
        { item: 'Net GST Liability', category: 'Current Liability', val: netGSTLiability.toFixed(2) },
        { item: 'Owner Net Equity', category: 'Capital', val: ownerEquity.toFixed(2) }
      ];
    } else if (activeTab === 'cash_flow') {
      title = 'Cash Flow Statement';
      summary = { 'Cash Inflows': `Rs. ${cashInflows.toFixed(2)}`, 'Cash Outflows': `Rs. ${cashOutflows.toFixed(2)}`, 'Net Cash Flow': `Rs. ${netCashFlow.toFixed(2)}` };
      cols = [{ header: 'Activity', dataKey: 'activity' }, { header: 'Type', dataKey: 'type' }, { header: 'Amount (Rs)', dataKey: 'amount' }];
      rows = [
        { activity: 'Customer Payments & Cash Sales', type: 'Inflow', amount: cashInflows.toFixed(2) },
        { activity: 'Vendor Payments & Expenses', type: 'Outflow', amount: cashOutflows.toFixed(2) },
        { activity: 'Net Operating Cash Flow', type: 'Net Change', amount: netCashFlow.toFixed(2) }
      ];
    } else if (activeTab === 'receivables_aging') {
      title = 'Receivables Aging Summary';
      cols = [{ header: 'Customer', dataKey: 'name' }, { header: 'Total (Rs)', dataKey: 'total' }, { header: '0-30 Days', dataKey: 'd0_30' }, { header: '31-60 Days', dataKey: 'd30_60' }, { header: '61-90 Days', dataKey: 'd60_90' }, { header: '90+ Days', dataKey: 'd90_plus' }];
      rows = receivablesAging.map(r => ({ name: r.party.name, total: r.totalOutstanding.toFixed(2), d0_30: r.d0_30.toFixed(2), d30_60: r.d30_60.toFixed(2), d60_90: r.d60_90.toFixed(2), d90_plus: r.d90_plus.toFixed(2) }));
    } else if (activeTab === 'day_book') {
      title = 'Day Book Transactions';
      cols = [{ header: 'Date', dataKey: 'date' }, { header: 'Type', dataKey: 'type' }, { header: 'Ref / Category', dataKey: 'ref' }, { header: 'Party / Notes', dataKey: 'party' }, { header: 'Amount (Rs)', dataKey: 'amount' }];
      rows = dayBookEntries.map(d => ({ date: format(parseISO(d.date), 'dd/MM/yyyy'), type: d.type, ref: d.ref, party: d.party, amount: d.amount.toFixed(2) }));
    } else {
      cols = [{ header: 'Metric / Name', dataKey: 'name' }, { header: 'Details / Amount', dataKey: 'val' }];
      rows = salesByItem.map(i => ({ name: i.name, val: `Qty: ${i.quantity} | Rev: Rs. ${i.revenue.toFixed(2)}` }));
    }

    downloadPDF(title, cols, rows, summary);
    addNotification('PDF Exported Successfully', 'success');
  };

  const handleExportCSV = () => {
    let title = `${activeTab}_export`;
    let rows: Record<string, unknown>[] = [];
    if (activeTab === 'day_book') {
      rows = dayBookEntries.map(d => ({ Date: d.date, Type: d.type, Reference: d.ref, Party: d.party, Amount: d.amount, Mode: d.mode }));
    } else if (activeTab === 'receivables_aging') {
      rows = receivablesAging.map(r => ({ Customer: r.party.name, Total: r.totalOutstanding, '0-30_Days': r.d0_30, '31-60_Days': r.d30_60, '61-90_Days': r.d60_90, '90+_Days': r.d90_plus }));
    } else if (activeTab === 'expense_category') {
      rows = expenseCategoryBreakdown.map(e => ({ Category: e.category, Amount: e.amount, Percentage: `${e.percentage}%` }));
    } else {
      rows = salesByParty.map(p => ({ Customer: p.name, Invoices: p.invoices, Total_Revenue: p.total }));
    }
    downloadCSV(title, rows);
    addNotification('CSV Exported Successfully', 'success');
  };

  const handleExportXLSX = () => {
    let title = `${activeTab}_excel_report`;
    let rows: Record<string, unknown>[] = [];
    if (activeTab === 'pnl') {
      rows = [
        { Metric: 'Sales Revenue', Amount: sales },
        { Metric: 'COGS', Amount: cogs },
        { Metric: 'Gross Profit', Amount: grossProfit },
        { Metric: 'Operating Expenses', Amount: operatingExpenses },
        { Metric: 'Inventory Loss', Amount: totalInventoryLoss },
        { Metric: 'Net Profit', Amount: netProfit }
      ];
    } else if (activeTab === 'tax_summary') {
      rows = taxSummaryByRate.map(t => ({ 'GST Rate': `${t.rate}%`, 'Output Taxable': t.outputTaxable, 'Output Tax': t.outputTax, 'Input Taxable': t.inputTaxable, 'Input Tax': t.inputTax }));
    } else {
      rows = dayBookEntries.map(d => ({ Date: d.date, Type: d.type, Ref: d.ref, Party: d.party, Amount: d.amount }));
    }
    downloadXLSX(title, rows);
    addNotification('XLSX Workbook Downloaded Successfully', 'success');
  };

  const handleExportGSTNJSON = () => {
    const gstnData = {
      gstin: profile?.name ? '27AABCU9603R1ZM' : '27AABCU9603R1ZM',
      fp: format(parseISO(appliedEndDate), 'MM2026'),
      gt: sales,
      cur_gt: sales,
      b2b: salesTx.filter(t => t.partyId && parties.find(p => p.id === t.partyId)?.gstin).map(t => ({
        ctin: parties.find(p => p.id === t.partyId)?.gstin,
        inv: [{ inum: t.number, idt: format(parseISO(t.date), 'dd-MM-yyyy'), val: t.grandTotal, pos: '27', rchrg: 'N', inv_typ: 'R', itms: t.items.map((item, idx) => ({ num: idx + 1, itm_det: { txval: item.netAmount, rt: item.taxRate, iamt: item.taxAmount } })) }]
      })),
      b2cs: [{ sply_ty: 'INTRA', rt: 18, txval: salesTx.filter(t => !parties.find(p => p.id === t.partyId)?.gstin).reduce((s, t) => s + t.subTotal, 0), iamt: outputGST }],
      hsn: { data: salesByItem.map((item, idx) => ({ num: idx + 1, hsn_sc: '8471', desc: item.name, uqc: 'NOS', qty: item.quantity, val: item.revenue, txval: item.revenue, iamt: item.revenue * 0.18 })) }
    };
    downloadJSON(`gstr1_returns_${appliedStartDate}_to_${appliedEndDate}`, gstnData);
    addNotification('GSTN GSTR-1 JSON File Downloaded', 'success');
  };

  const handleExportBulkPackage = () => {
    const bulkData = {
      businessInfo: { name: profile?.name || 'UdyamMitra Enterprise', period: `${appliedStartDate} to ${appliedEndDate}` },
      profitAndLoss: { sales, cogs, grossProfit, operatingExpenses, totalExpenses, netProfit },
      balanceSheet: { totalAssets, totalLiabilities, ownerEquity, totalBankCashBalance, totalStockValuation, totalReceivables, totalPayables },
      cashFlow: { cashInflows, cashOutflows, netCashFlow },
      taxSummary: taxSummaryByRate,
      receivablesAging,
      payablesAging,
      dayBookEntries
    };
    downloadJSON(`udyammitra_full_fy_package_${appliedStartDate}_to_${appliedEndDate}`, bulkData);
    addNotification('Full FY Financial Package Exported as JSON Package', 'success');
  };

  const handleSaveSnapshot = async () => {
    if (!profile?.currentBusinessId) return;
    try {
      await saveSnapshot({
        businessId: profile.currentBusinessId,
        type: activeTab as any,
        name: `${activeTab.toUpperCase()} Report - ${format(new Date(), 'MMM dd yyyy')}`,
        dateRange: { start: appliedStartDate, end: appliedEndDate },
        filters: { partyId: appliedPartyId, itemId: appliedItemId },
        data: { sales, cogs, grossProfit, totalExpenses, operatingExpenses, totalInventoryLoss, netProfit, totalReceivables, totalPayables },
        createdBy: profile.id
      });
      addNotification('Report Snapshot Saved to Saved Reports!', 'success');
    } catch {
      addNotification('Failed to save snapshot', 'error');
    }
  };


  // Pagination helper
  const renderPagination = (totalItems: number) => {
    const totalPages = Math.ceil(totalItems / itemsPerPage);
    if (totalPages <= 1) return null;
    return (
      <div className="flex items-center justify-between p-4 border-t border-white/[0.04] bg-[#0a0a0a]">
        <span className="text-xs font-semibold text-zinc-500">
          Showing {(currentPage - 1) * itemsPerPage + 1} to {Math.min(currentPage * itemsPerPage, totalItems)} of {totalItems}
        </span>
        <div className="flex gap-2">
          <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="p-1.5 rounded-lg bg-white/5 text-white disabled:opacity-50 hover:bg-white/10">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="p-1.5 rounded-lg bg-white/5 text-white disabled:opacity-50 hover:bg-white/10">
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  const paginate = <T,>(array: T[]) => array.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-12 w-full pt-4">
      {/* HEADER & TOP CONTROLS */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 print:hidden">
        <div>
          <h1 className="text-3xl font-heading font-semibold tracking-tight text-white leading-tight">Reports & Compliance Hub</h1>
          <p className="text-sm font-medium text-zinc-400 mt-1">Financial Statements, GST Portals, Registers, & Aging Analytics.</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link href="/reports/saved" className="flex items-center gap-2 bg-white/[0.02] border border-white/[0.04] text-white font-heading font-semibold px-3.5 py-2 rounded-xl hover:bg-white/[0.04] transition-all shadow-sm text-xs">
            <Bookmark className="h-4 w-4 text-[#33D17A]" /> Saved
          </Link>
          <button onClick={handleSaveSnapshot} className="flex items-center gap-2 bg-white/[0.02] border border-white/[0.04] text-[#33D17A] font-heading font-semibold px-3.5 py-2 rounded-xl hover:bg-[#33D17A]/10 transition-all shadow-sm text-xs">
            <Save className="h-4 w-4" /> Snapshot
          </button>

          {/* EXPORT DROPDOWN */}
          <div className="relative group">
            <button className="flex items-center gap-2 bg-[#33D17A] text-[#062E1B] font-heading font-bold px-4 py-2 rounded-xl hover:bg-[#33D17A]/90 transition-all shadow-md text-xs">
              <Download className="h-4 w-4" /> Export Options
            </button>
            <div className="absolute right-0 mt-2 w-56 bg-[#111310] border border-white/10 rounded-xl shadow-2xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50 overflow-hidden py-1">
              <button onClick={handleExportPDF} className="w-full flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/5 border-b border-white/5">
                <FileText className="w-4 h-4 text-red-400" /> Export as PDF (Letterhead)
              </button>
              <button onClick={handleExportXLSX} className="w-full flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/5 border-b border-white/5">
                <FileSpreadsheet className="w-4 h-4 text-emerald-400" /> Export as Excel (.xlsx)
              </button>
              <button onClick={handleExportCSV} className="w-full flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/5 border-b border-white/5">
                <FileText className="w-4 h-4 text-blue-400" /> Export as CSV
              </button>
              <button onClick={handleExportGSTNJSON} className="w-full flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/5 border-b border-white/5">
                <FileCode className="w-4 h-4 text-amber-400" /> Download GSTN JSON (GSTR-1)
              </button>
              <button onClick={handleExportBulkPackage} className="w-full flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#33D17A] hover:bg-[#33D17A]/10">
                <Layers className="w-4 h-4" /> Bulk FY Package (.json)
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* NAVIGATION SIDEBAR */}
        <div className="w-full lg:w-60 shrink-0 bg-[#0A0A0A] rounded-2xl border border-white/[0.04] p-3 shadow-sm flex flex-col gap-5 sticky top-6 print:hidden">
          <div className="space-y-1">
            <h4 className="text-[9px] font-mono font-bold uppercase tracking-widest text-zinc-500 mb-2 px-3">Financial Statements</h4>
            <button onClick={() => handleTabChange('pnl')} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${activeTab === 'pnl' ? 'bg-[#33D17A]/15 text-[#54D68C]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <TrendingUp className="h-4 w-4" /> Profit & Loss
            </button>
            <button onClick={() => handleTabChange('balance_sheet')} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${activeTab === 'balance_sheet' ? 'bg-[#33D17A]/15 text-[#54D68C]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <Scale className="h-4 w-4" /> Balance Sheet
            </button>
            <button onClick={() => handleTabChange('cash_flow')} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${activeTab === 'cash_flow' ? 'bg-[#33D17A]/15 text-[#54D68C]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <RefreshCw className="h-4 w-4" /> Cash Flow
            </button>
          </div>

          <div className="space-y-1">
            <h4 className="text-[9px] font-mono font-bold uppercase tracking-widest text-zinc-500 mb-2 px-3">GST & Registers</h4>
            <button onClick={() => handleTabChange('gst')} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${activeTab === 'gst' ? 'bg-[#33D17A]/15 text-[#54D68C]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <FileCode className="h-4 w-4" /> GSTR-1 & 3B Summary
            </button>
            <button onClick={() => handleTabChange('sales_register')} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${activeTab === 'sales_register' ? 'bg-[#33D17A]/15 text-[#54D68C]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <FileSpreadsheet className="h-4 w-4" /> Sales Register
            </button>
            <button onClick={() => handleTabChange('purchase_register')} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${activeTab === 'purchase_register' ? 'bg-[#33D17A]/15 text-[#54D68C]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <FileSpreadsheet className="h-4 w-4" /> Purchase Register
            </button>
            <button onClick={() => handleTabChange('tax_summary')} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${activeTab === 'tax_summary' ? 'bg-[#33D17A]/15 text-[#54D68C]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <FileText className="h-4 w-4" /> Tax Rate Summary
            </button>
          </div>

          <div className="space-y-1">
            <h4 className="text-[9px] font-mono font-bold uppercase tracking-widest text-zinc-500 mb-2 px-3">Party & Aging</h4>
            <button onClick={() => handleTabChange('party_ledger')} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${activeTab === 'party_ledger' ? 'bg-[#33D17A]/15 text-[#54D68C]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <Users className="h-4 w-4" /> Party Ledger
            </button>
            <button onClick={() => handleTabChange('receivables_aging')} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${activeTab === 'receivables_aging' ? 'bg-[#33D17A]/15 text-[#54D68C]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <Clock className="h-4 w-4" /> Receivables Aging
            </button>
            <button onClick={() => handleTabChange('payables_aging')} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${activeTab === 'payables_aging' ? 'bg-[#33D17A]/15 text-[#54D68C]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <Clock className="h-4 w-4" /> Payables Aging
            </button>
          </div>

          <div className="space-y-1">
            <h4 className="text-[9px] font-mono font-bold uppercase tracking-widest text-zinc-500 mb-2 px-3">Operations & Stock</h4>
            <button onClick={() => handleTabChange('day_book')} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${activeTab === 'day_book' ? 'bg-[#33D17A]/15 text-[#54D68C]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <Layers className="h-4 w-4" /> Day Book
            </button>
            <button onClick={() => handleTabChange('expense_category')} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${activeTab === 'expense_category' ? 'bg-[#33D17A]/15 text-[#54D68C]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <PieChart className="h-4 w-4" /> Expense Breakdown
            </button>
            <button onClick={() => handleTabChange('stock')} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${activeTab === 'stock' ? 'bg-[#33D17A]/15 text-[#54D68C]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <Package className="h-4 w-4" /> Stock Valuation
            </button>
            <button onClick={() => handleTabChange('dead_stock')} className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${activeTab === 'dead_stock' ? 'bg-[#33D17A]/15 text-[#54D68C]' : 'text-zinc-400 hover:text-white hover:bg-white/[0.02]'}`}>
              <AlertCircle className="h-4 w-4" /> Dead Stock
            </button>
          </div>
        </div>

        {/* MAIN DISPLAY AREA */}
        <div className="flex-1 min-w-0 space-y-6">
          {/* COMPACT FILTER BAR WITH EXPLICIT APPLY BUTTON */}
          <div className="bg-[#0A0A0A] p-3 rounded-xl border border-white/[0.04] shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 print:hidden">
            <div className="flex items-center gap-2 pl-2">
              <Filter className="w-4 h-4 text-zinc-500" />
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">Period & Filters</span>
            </div>

            <div className="flex flex-1 flex-wrap items-center gap-3 w-full sm:w-auto">
              <div className="flex items-center gap-2 flex-1 sm:flex-none">
                <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="px-3 py-1.5 bg-[#111] border border-white/10 rounded-lg text-xs font-medium text-white focus:outline-none focus:border-[#33D17A] w-full sm:w-auto [color-scheme:dark]" />
                <span className="text-zinc-600 text-xs">-</span>
                <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="px-3 py-1.5 bg-[#111] border border-white/10 rounded-lg text-xs font-medium text-white focus:outline-none focus:border-[#33D17A] w-full sm:w-auto [color-scheme:dark]" />
              </div>
              <select value={filterPartyId} onChange={e => setFilterPartyId(e.target.value)} className="px-3 py-1.5 bg-[#111] border border-white/10 rounded-lg text-xs font-medium text-white focus:outline-none focus:border-[#33D17A]">
                <option value="all">All Parties</option>
                {parties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <select value={filterItemId} onChange={e => setFilterItemId(e.target.value)} className="px-3 py-1.5 bg-[#111] border border-white/10 rounded-lg text-xs font-medium text-white focus:outline-none focus:border-[#33D17A]">
                <option value="all">All Items</option>
                {items.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>

              <button
                onClick={handleApplyFilters}
                className={`flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  isFilterDirty
                    ? 'bg-[#33D17A] text-[#062E1B] hover:bg-[#33D17A]/90'
                    : 'bg-white/10 text-white hover:bg-white/15'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{isFilterDirty ? 'Apply Filters' : 'Applied'}</span>
              </button>

            </div>
          </div>


          {isLoading ? (
            <div className="p-12 text-center text-zinc-500 bg-[#0A0A0A] rounded-2xl border border-white/[0.04]">
              Loading report telemetry...
            </div>
          ) : (
            <div className="grid gap-6">

              {/* 1. PROFIT & LOSS STATEMENT */}
              {activeTab === 'pnl' && (
                <div className="grid md:grid-cols-2 gap-6">
                  <div className="bg-[#0A0A0A] p-8 rounded-2xl border border-white/[0.04] shadow-sm space-y-6">
                    <div>
                      <h2 className="text-xl font-heading font-semibold text-white">Profit & Loss Statement</h2>
                      <p className="text-[10px] font-mono font-semibold uppercase tracking-[0.2em] text-zinc-500 mt-1">Period: {appliedStartDate} to {appliedEndDate}</p>

                    </div>
                    <div className="space-y-3.5">
                      <div className="flex justify-between items-center py-2.5 border-b border-white/[0.04]">
                        <span className="text-zinc-400 font-medium text-sm">Total Sales Revenue</span>
                        <span className="font-semibold text-white text-base flex items-center"><span>₹</span><NumberFlow value={sales} format={{ maximumFractionDigits: 2 }} /></span>
                      </div>
                      <div className="flex justify-between items-center py-2.5 border-b border-white/[0.04]">
                        <span className="text-zinc-400 font-medium text-sm">Cost of Goods Sold (COGS)</span>
                        <span className="font-semibold text-white text-base flex items-center"><span>₹</span><NumberFlow value={cogs} format={{ maximumFractionDigits: 2 }} /></span>
                      </div>
                      <div className="flex justify-between items-center py-4 border-b border-white/[0.08]">
                        <span className="font-semibold text-white text-sm uppercase font-mono">Gross Profit</span>
                        <span className={`font-semibold text-xl flex items-center ${grossProfit >= 0 ? 'text-[#54D68C]' : 'text-red-500'}`}>
                          <span>₹</span><NumberFlow value={grossProfit} format={{ maximumFractionDigits: 2 }} />
                        </span>
                      </div>
                      <div className="flex justify-between items-center py-2.5 border-b border-white/[0.04]">
                        <span className="text-zinc-400 font-medium text-sm">Operating Expenses</span>
                        <span className="font-semibold text-white text-base flex items-center"><span>₹</span><NumberFlow value={operatingExpenses} format={{ maximumFractionDigits: 2 }} /></span>
                      </div>
                      {totalInventoryLoss > 0 && (
                        <div className="flex justify-between items-center py-2.5 border-b border-white/[0.04]">
                          <span className="text-red-400/80 font-medium text-sm">Inventory Damage/Expiry Loss</span>
                          <span className="font-semibold text-red-500 text-base flex items-center"><span>₹</span><NumberFlow value={totalInventoryLoss} format={{ maximumFractionDigits: 2 }} /></span>
                        </div>
                      )}
                      <div className="flex justify-between items-center py-5">
                        <span className="font-bold text-white text-lg uppercase font-mono">Net Profit</span>
                        <span className={`font-black text-3xl flex items-center ${netProfit >= 0 ? 'text-[#33D17A]' : 'text-red-500'}`}>
                          <span>₹</span><NumberFlow value={netProfit} format={{ maximumFractionDigits: 2 }} />
                        </span>
                      </div>

                      {/* Comparative Box */}
                      <div className="p-4 bg-white/[0.02] border border-white/[0.05] rounded-xl flex items-center justify-between text-xs mt-4">
                        <span className="text-zinc-400 font-medium">Prev Period Net Profit: <strong className="text-white">₹{prevNetProfit.toFixed(2)}</strong></span>
                        <span className={`font-bold flex items-center gap-1 ${netProfit >= prevNetProfit ? 'text-[#54D68C]' : 'text-red-400'}`}>
                          {netProfit >= prevNetProfit ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
                          {prevNetProfit > 0 ? `${(((netProfit - prevNetProfit) / prevNetProfit) * 100).toFixed(1)}%` : 'N/A'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-[#0A0A0A] p-6 rounded-2xl border border-white/[0.04] shadow-sm flex flex-col justify-between">
                    <div>
                      <h2 className="text-lg font-bold text-white mb-2">Profit Breakdown Visual</h2>
                      <p className="text-xs text-zinc-500 mb-6">Revenue vs Cost vs Expenses vs Net Margins</p>
                    </div>
                    <div className="h-[280px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={pnlChartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#222" />
                          <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 12, fontWeight: 'bold' }} />
                          <YAxis axisLine={false} tickLine={false} tickFormatter={(val) => `₹${val}`} tick={{ fill: '#94a3b8', fontSize: 12, fontWeight: 'bold' }} />
                          <Tooltip formatter={(value) => `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`} cursor={{ fill: 'rgba(255,255,255,0.05)' }} contentStyle={{ backgroundColor: '#111', borderColor: 'rgba(255,255,255,0.1)', color: '#fff', borderRadius: '12px' }} />
                          <Bar dataKey="amount" radius={[4, 4, 0, 0]} maxBarSize={55} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              )}

              {/* 2. BALANCE SHEET */}
              {activeTab === 'balance_sheet' && (
                <div className="bg-[#0A0A0A] p-8 rounded-2xl border border-white/[0.04] space-y-8">
                  <div className="flex justify-between items-start border-b border-white/[0.04] pb-6">
                    <div>
                      <h2 className="text-2xl font-heading font-semibold text-white">Balance Sheet</h2>
                      <p className="text-xs text-zinc-400 mt-1">Snapshot of Business Assets, Liabilities, and Owner Net Worth</p>
                    </div>
                    <div className="text-right font-mono">
                      <span className="text-[10px] uppercase text-zinc-500 tracking-widest block">Equity Health</span>
                      <span className={`text-xl font-bold ${ownerEquity >= 0 ? 'text-[#33D17A]' : 'text-red-400'}`}>₹{ownerEquity.toFixed(2)}</span>
                    </div>
                  </div>

                  <div className="grid md:grid-cols-2 gap-8">
                    {/* ASSETS */}
                    <div className="space-y-4">
                      <h3 className="text-sm font-mono uppercase font-bold text-[#54D68C] tracking-wider border-b border-white/10 pb-2">Assets</h3>
                      <div className="flex justify-between items-center py-2 border-b border-white/[0.04] text-sm">
                        <span className="text-zinc-300">Bank & Cash Accounts</span>
                        <span className="font-semibold text-white">₹{totalBankCashBalance.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-white/[0.04] text-sm">
                        <span className="text-zinc-300">Inventory Stock Valuation</span>
                        <span className="font-semibold text-white">₹{totalStockValuation.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-white/[0.04] text-sm">
                        <span className="text-zinc-300">Accounts Receivable (Debtors)</span>
                        <span className="font-semibold text-white">₹{totalReceivables.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center py-3 bg-[#33D17A]/10 px-4 rounded-xl font-bold text-white text-base">
                        <span>Total Assets</span>
                        <span className="text-[#33D17A]">₹{totalAssets.toFixed(2)}</span>
                      </div>
                    </div>

                    {/* LIABILITIES & EQUITY */}
                    <div className="space-y-4">
                      <h3 className="text-sm font-mono uppercase font-bold text-orange-400 tracking-wider border-b border-white/10 pb-2">Liabilities & Capital</h3>
                      <div className="flex justify-between items-center py-2 border-b border-white/[0.04] text-sm">
                        <span className="text-zinc-300">Accounts Payable (Creditors)</span>
                        <span className="font-semibold text-white">₹{totalPayables.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-white/[0.04] text-sm">
                        <span className="text-zinc-300">Output GST Liability (Net)</span>
                        <span className="font-semibold text-white">₹{netGSTLiability.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-white/[0.04] text-sm">
                        <span className="text-zinc-300">Owner Net Equity</span>
                        <span className="font-semibold text-white">₹{ownerEquity.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between items-center py-3 bg-orange-500/10 px-4 rounded-xl font-bold text-white text-base">
                        <span>Total Liabilities & Equity</span>
                        <span className="text-orange-400">₹{(totalLiabilities + ownerEquity).toFixed(2)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 3. CASH FLOW STATEMENT */}
              {activeTab === 'cash_flow' && (
                <div className="bg-[#0A0A0A] p-8 rounded-2xl border border-white/[0.04] space-y-6 max-w-4xl">
                  <div>
                    <h2 className="text-xl font-heading font-semibold text-white">Cash Flow Statement</h2>
                    <p className="text-xs text-zinc-400 mt-1">Real inflow vs outflow from operational transactions</p>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-4">
                    <div className="p-6 bg-blue-500/10 border border-blue-500/20 rounded-2xl">
                      <span className="text-[10px] font-mono uppercase tracking-widest text-blue-400 font-bold">Total Inflows</span>
                      <p className="text-2xl font-bold text-blue-400 mt-2">₹{cashInflows.toFixed(2)}</p>
                    </div>
                    <div className="p-6 bg-amber-500/10 border border-amber-500/20 rounded-2xl">
                      <span className="text-[10px] font-mono uppercase tracking-widest text-amber-400 font-bold">Total Outflows</span>
                      <p className="text-2xl font-bold text-amber-400 mt-2">₹{cashOutflows.toFixed(2)}</p>
                    </div>
                    <div className={`p-6 border rounded-2xl ${netCashFlow >= 0 ? 'bg-[#33D17A]/10 border-[#33D17A]/20' : 'bg-red-500/10 border-red-500/20'}`}>
                      <span className={`text-[10px] font-mono uppercase tracking-widest font-bold ${netCashFlow >= 0 ? 'text-[#54D68C]' : 'text-red-400'}`}>Net Operating Flow</span>
                      <p className={`text-2xl font-bold mt-2 ${netCashFlow >= 0 ? 'text-[#33D17A]' : 'text-red-500'}`}>₹{netCashFlow.toFixed(2)}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* 4. GSTR-1 & 3B READY SUMMARY */}
              {activeTab === 'gst' && (
                <div className="bg-[#0A0A0A] p-8 rounded-2xl border border-white/[0.04] space-y-6">
                  <div className="flex justify-between items-center border-b border-white/[0.04] pb-4">
                    <div>
                      <h2 className="text-xl font-heading font-semibold text-white">GST Filing Telemetry (GSTR-1 / GSTR-3B)</h2>
                      <p className="text-xs text-zinc-400 mt-1">GST Portal-ready supplies summary & JSON output format</p>
                    </div>
                    <button onClick={handleExportGSTNJSON} className="flex items-center gap-2 bg-amber-500/20 text-amber-400 border border-amber-500/30 px-4 py-2 rounded-xl text-xs font-bold hover:bg-amber-500/30">
                      <FileCode className="w-4 h-4" /> Download GSTN JSON
                    </button>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-6">
                    <div className="p-6 bg-blue-500/10 border border-blue-500/20 rounded-2xl space-y-2">
                      <h4 className="text-xs font-mono font-bold text-blue-400 uppercase">Outward Supplies (GSTR-1 / 3B Table 3.1)</h4>
                      <p className="text-3xl font-bold text-white">₹{sales.toFixed(2)}</p>
                      <p className="text-xs text-blue-300 font-semibold">Total Output Tax (CGST + SGST + IGST): ₹{outputGST.toFixed(2)}</p>
                    </div>
                    <div className="p-6 bg-purple-500/10 border border-purple-500/20 rounded-2xl space-y-2">
                      <h4 className="text-xs font-mono font-bold text-purple-400 uppercase">Inward Supplies Eligible for ITC (3B Table 4)</h4>
                      <p className="text-3xl font-bold text-white">₹{purchaseTx.reduce((sum, t) => sum + t.subTotal, 0).toFixed(2)}</p>
                      <p className="text-xs text-purple-300 font-semibold">Total Eligible Input Tax Credit: ₹{inputGST.toFixed(2)}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* 5. SALES REGISTER & PURCHASE REGISTER */}
              {(activeTab === 'sales_register' || activeTab === 'purchase_register') && (
                <div className="bg-[#0A0A0A] rounded-2xl border border-white/[0.04] overflow-hidden shadow-sm">
                  <div className="p-6 border-b border-white/[0.04] flex justify-between items-center">
                    <h2 className="text-xl font-heading font-semibold text-white">
                      {activeTab === 'sales_register' ? 'Itemized Sales Register' : 'Itemized Purchase Register'}
                    </h2>
                    <span className="text-xs text-zinc-500 font-mono">Count: {(activeTab === 'sales_register' ? salesTx : purchaseTx).length} Invoices</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-medium">
                      <thead className="bg-[#111] text-[9px] uppercase font-mono font-semibold tracking-[0.2em] text-zinc-500 border-b border-white/[0.04]">
                        <tr>
                          <th className="px-6 py-4">Date</th>
                          <th className="px-6 py-4">Bill No</th>
                          <th className="px-6 py-4">Party Name</th>
                          <th className="px-6 py-4 text-right">Taxable Value</th>
                          <th className="px-6 py-4 text-right">Tax Amount</th>
                          <th className="px-6 py-4 text-right">Grand Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.04]">
                        {paginate(activeTab === 'sales_register' ? salesTx : purchaseTx).map((tx) => (
                          <tr key={tx.id} className="hover:bg-white/[0.02] text-sm">
                            <td className="px-6 py-4 text-zinc-400">{tx.date}</td>
                            <td className="px-6 py-4 text-white font-semibold">{tx.number}</td>
                            <td className="px-6 py-4 text-zinc-300">{tx.partyName}</td>
                            <td className="px-6 py-4 text-right text-zinc-300">₹{tx.subTotal.toFixed(2)}</td>
                            <td className="px-6 py-4 text-right text-amber-400 font-semibold">₹{tx.taxAmountTotal.toFixed(2)}</td>
                            <td className="px-6 py-4 text-right text-[#33D17A] font-bold">₹{tx.grandTotal.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {renderPagination((activeTab === 'sales_register' ? salesTx : purchaseTx).length)}
                </div>
              )}

              {/* 6. PARTY LEDGER */}
              {activeTab === 'party_ledger' && (
                <div className="bg-[#0A0A0A] p-6 rounded-2xl border border-white/[0.04] space-y-6">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-white/[0.04] pb-4">
                    <div>
                      <h2 className="text-xl font-heading font-semibold text-white">Party Ledger Statement</h2>
                      <p className="text-xs text-zinc-400 mt-0.5">Complete statement of account with running balance</p>
                    </div>
                    <select value={selectedLedgerPartyId} onChange={e => setSelectedLedgerPartyId(e.target.value)} className="px-4 py-2 bg-[#111] border border-white/10 rounded-xl text-xs font-bold text-white focus:outline-none focus:border-[#33D17A]">
                      {parties.map(p => <option key={p.id} value={p.id}>{p.name} ({p.type.toUpperCase()})</option>)}
                    </select>
                  </div>

                  {selectedLedgerParty && (
                    <div className="overflow-x-auto rounded-xl border border-white/[0.04]">
                      <table className="w-full text-left font-medium text-sm">
                        <thead className="bg-[#111] text-[9px] uppercase font-mono font-semibold tracking-widest text-zinc-500 border-b border-white/[0.04]">
                          <tr>
                            <th className="px-4 py-3">Date</th>
                            <th className="px-4 py-3">Type</th>
                            <th className="px-4 py-3">Ref No</th>
                            <th className="px-4 py-3 text-right">Debit (+)</th>
                            <th className="px-4 py-3 text-right">Credit (-)</th>
                            <th className="px-4 py-3 text-right">Running Balance</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.04]">
                          <tr className="bg-white/[0.01]">
                            <td className="px-4 py-3 text-zinc-500 font-mono text-xs">{startDate}</td>
                            <td className="px-4 py-3 text-zinc-400 font-bold" colSpan={4}>OPENING BALANCE</td>
                            <td className="px-4 py-3 text-right font-bold text-white">₹{selectedLedgerParty.openingBalance.toFixed(2)}</td>
                          </tr>
                          {partyLedgerEntries.map((e, idx) => (
                            <tr key={idx} className="hover:bg-white/[0.02]">
                              <td className="px-4 py-3 text-zinc-400">{e.date}</td>
                              <td className="px-4 py-3 text-zinc-300 font-semibold">{e.type}</td>
                              <td className="px-4 py-3 text-white">{e.number}</td>
                              <td className="px-4 py-3 text-right text-blue-400 font-semibold">{e.debit > 0 ? `₹${e.debit.toFixed(2)}` : '-'}</td>
                              <td className="px-4 py-3 text-right text-emerald-400 font-semibold">{e.credit > 0 ? `₹${e.credit.toFixed(2)}` : '-'}</td>
                              <td className="px-4 py-3 text-right font-bold text-white">₹{e.runningBalance.toFixed(2)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* 7 & 8. RECEIVABLES & PAYABLES AGING */}
              {(activeTab === 'receivables_aging' || activeTab === 'payables_aging') && (
                <div className="bg-[#0A0A0A] rounded-2xl border border-white/[0.04] overflow-hidden">
                  <div className="p-6 border-b border-white/[0.04]">
                    <h2 className="text-xl font-heading font-semibold text-white">
                      {activeTab === 'receivables_aging' ? 'Receivables Aging Analysis (Money to Collect)' : 'Payables Aging Analysis (Money to Pay)'}
                    </h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-medium text-sm">
                      <thead className="bg-[#111] text-[9px] uppercase font-mono font-semibold tracking-widest text-zinc-500 border-b border-white/[0.04]">
                        <tr>
                          <th className="px-6 py-4">Party Name</th>
                          <th className="px-6 py-4 text-right">Total Outstanding</th>
                          <th className="px-6 py-4 text-right">0–30 Days</th>
                          <th className="px-6 py-4 text-right">31–60 Days</th>
                          <th className="px-6 py-4 text-right">61–90 Days</th>
                          <th className="px-6 py-4 text-right">90+ Days</th>
                          <th className="px-6 py-4 text-center">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.04]">
                        {(activeTab === 'receivables_aging' ? receivablesAging : payablesAging).map((item, idx) => (
                          <tr key={idx} className="hover:bg-white/[0.02]">
                            <td className="px-6 py-4 text-white font-semibold">{item.party.name}</td>
                            <td className="px-6 py-4 text-right font-bold text-amber-400">₹{item.totalOutstanding.toFixed(2)}</td>
                            <td className="px-6 py-4 text-right text-zinc-300">₹{item.d0_30.toFixed(2)}</td>
                            <td className="px-6 py-4 text-right text-amber-300">₹{item.d30_60.toFixed(2)}</td>
                            <td className="px-6 py-4 text-right text-orange-400">₹{item.d60_90.toFixed(2)}</td>
                            <td className="px-6 py-4 text-right text-red-500 font-bold">₹{item.d90_plus.toFixed(2)}</td>
                            <td className="px-6 py-4 text-center">
                              {item.party.phone && (
                                <button onClick={() => sendWhatsAppReminder(item.party.name, item.party.phone!, item.totalOutstanding)} className="p-2 text-zinc-400 hover:text-[#33D17A] transition-colors" title="Send WhatsApp Reminder">
                                  <MessageCircle className="w-4 h-4" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 9. DAY BOOK */}
              {activeTab === 'day_book' && (
                <div className="bg-[#0A0A0A] rounded-2xl border border-white/[0.04] overflow-hidden">
                  <div className="p-6 border-b border-white/[0.04]">
                    <h2 className="text-xl font-heading font-semibold text-white">Chronological Day Book</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-medium text-sm">
                      <thead className="bg-[#111] text-[9px] uppercase font-mono font-semibold tracking-widest text-zinc-500 border-b border-white/[0.04]">
                        <tr>
                          <th className="px-6 py-4">Date</th>
                          <th className="px-6 py-4">Type</th>
                          <th className="px-6 py-4">Ref / Category</th>
                          <th className="px-6 py-4">Party / Notes</th>
                          <th className="px-6 py-4 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.04]">
                        {paginate(dayBookEntries).map((entry) => (
                          <tr key={entry.id} className="hover:bg-white/[0.02]">
                            <td className="px-6 py-4 text-zinc-400">{entry.date}</td>
                            <td className="px-6 py-4 font-semibold text-white">{entry.type}</td>
                            <td className="px-6 py-4 text-zinc-300">{entry.ref}</td>
                            <td className="px-6 py-4 text-zinc-400">{entry.party}</td>
                            <td className="px-6 py-4 text-right font-bold text-[#33D17A]">₹{entry.amount.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {renderPagination(dayBookEntries.length)}
                </div>
              )}

              {/* 10. EXPENSE CATEGORY BREAKDOWN */}
              {activeTab === 'expense_category' && (
                <div className="bg-[#0A0A0A] p-8 rounded-2xl border border-white/[0.04] space-y-6">
                  <h2 className="text-xl font-heading font-semibold text-white">Expense Category Breakdown</h2>
                  <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4">
                    {expenseCategoryBreakdown.map((cat, idx) => (
                      <div key={idx} className="p-5 bg-white/[0.02] border border-white/[0.04] rounded-xl space-y-2">
                        <div className="flex justify-between text-xs text-zinc-400">
                          <span className="font-semibold">{cat.category}</span>
                          <span className="text-[#33D17A] font-bold">{cat.percentage}%</span>
                        </div>
                        <p className="text-xl font-bold text-white">₹{cat.amount.toFixed(2)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 11. TAX RATE SUMMARY */}
              {activeTab === 'tax_summary' && (
                <div className="bg-[#0A0A0A] rounded-2xl border border-white/[0.04] overflow-hidden">
                  <div className="p-6 border-b border-white/[0.04]">
                    <h2 className="text-xl font-heading font-semibold text-white">GST Rate-wise Tax Summary</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-medium text-sm">
                      <thead className="bg-[#111] text-[9px] uppercase font-mono font-semibold tracking-widest text-zinc-500 border-b border-white/[0.04]">
                        <tr>
                          <th className="px-6 py-4">GST Rate</th>
                          <th className="px-6 py-4 text-right">Output Taxable Value</th>
                          <th className="px-6 py-4 text-right">Output Tax Collected</th>
                          <th className="px-6 py-4 text-right">Input Taxable Value</th>
                          <th className="px-6 py-4 text-right">Input Tax Credit (ITC)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.04]">
                        {taxSummaryByRate.map((row) => (
                          <tr key={row.rate} className="hover:bg-white/[0.02]">
                            <td className="px-6 py-4 font-bold text-white">{row.rate}% GST</td>
                            <td className="px-6 py-4 text-right text-zinc-300">₹{row.outputTaxable.toFixed(2)}</td>
                            <td className="px-6 py-4 text-right text-amber-400 font-semibold">₹{row.outputTax.toFixed(2)}</td>
                            <td className="px-6 py-4 text-right text-zinc-300">₹{row.inputTaxable.toFixed(2)}</td>
                            <td className="px-6 py-4 text-right text-emerald-400 font-semibold">₹{row.inputTax.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 12. STOCK VALUATION */}
              {activeTab === 'stock' && (
                <div className="bg-[#0A0A0A] rounded-2xl border border-white/[0.04] overflow-hidden">
                  <div className="p-6 border-b border-white/[0.04] flex justify-between items-center">
                    <h2 className="text-xl font-heading font-semibold text-white">Stock Valuation Summary</h2>
                    <p className="text-sm font-bold text-[#33D17A]">Total Value: ₹{totalStockValuation.toFixed(2)}</p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-medium text-sm">
                      <thead className="bg-[#111] text-[9px] uppercase font-mono font-semibold tracking-widest text-zinc-500 border-b border-white/[0.04]">
                        <tr>
                          <th className="px-6 py-4">Item Name</th>
                          <th className="px-6 py-4 text-right">In Stock Qty</th>
                          <th className="px-6 py-4 text-right">Purchase Price</th>
                          <th className="px-6 py-4 text-right">Stock Valuation</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.04]">
                        {paginate(items.filter(i => i.type === 'product')).map((item) => (
                          <tr key={item.id} className="hover:bg-white/[0.02]">
                            <td className="px-6 py-4 text-white font-semibold">{item.name}</td>
                            <td className="px-6 py-4 text-right text-zinc-300">{item.currentStock} {item.unit}</td>
                            <td className="px-6 py-4 text-right text-zinc-400">₹{item.purchasePrice.toFixed(2)}</td>
                            <td className="px-6 py-4 text-right font-bold text-[#33D17A]">₹{(item.currentStock * item.purchasePrice).toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {renderPagination(items.filter(i => i.type === 'product').length)}
                </div>
              )}

              {/* 13. DEAD STOCK */}
              {activeTab === 'dead_stock' && (
                <div className="bg-[#0A0A0A] rounded-2xl border border-white/[0.04] overflow-hidden">
                  <div className="p-6 border-b border-white/[0.04]">
                    <h2 className="text-xl font-heading font-semibold text-white">Dead Stock Report (&gt;30 Days Inactive)</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-medium text-sm">
                      <thead className="bg-[#111] text-[9px] uppercase font-mono font-semibold tracking-widest text-zinc-500 border-b border-white/[0.04]">
                        <tr>
                          <th className="px-6 py-4">Product Name</th>
                          <th className="px-6 py-4 text-right">Stock Qty</th>
                          <th className="px-6 py-4 text-right">Idle Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.04]">
                        {deadStockItems.map((item) => (
                          <tr key={item.id} className="hover:bg-white/[0.02]">
                            <td className="px-6 py-4 text-white font-semibold">{item.name}</td>
                            <td className="px-6 py-4 text-right text-zinc-400">{item.currentStock} {item.unit}</td>
                            <td className="px-6 py-4 text-right text-red-400 font-bold">₹{(item.currentStock * item.purchasePrice).toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

            </div>
          )}
        </div>
      </div>
    </div>
  );
}
