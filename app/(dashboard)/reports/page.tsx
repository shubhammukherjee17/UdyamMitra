'use client';

import dynamic from 'next/dynamic';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { format, startOfMonth, endOfMonth } from 'date-fns';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import {
  Download, FileText, PieChart, TrendingUp, Users, Package, Filter, Save, ChevronLeft, ChevronRight,
  Bookmark, MessageCircle, Scale, Clock, Layers, FileSpreadsheet, FileCode, AlertCircle, CheckCircle2, RefreshCw,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useOperationalCashFlow } from '@/hooks/useOperationalCashFlow';
import { usePartyBalances } from '@/hooks/usePartyBalances';
import { useTransactionStore } from '@/store/useTransactionStore';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useExpenseStore } from '@/store/useExpenseStore';
import { useReportStore } from '@/store/useReportStore';
import { useBankStore } from '@/store/useBankStore';
import { useNotificationStore } from '@/store/useNotificationStore';
import { useBookToday } from '@/hooks/useBookToday';
import { buildFinancialReports, type ReportFilters } from '@/lib/reports/financial';
import { createReportDataset, reportCellText, reportExportRows, type ReportTab } from '@/lib/reports/datasets';
import { ReportTable } from '@/components/reports/ReportTable';
import { FinancialHealth } from '@/components/reports/FinancialHealth';
import { Gstr1Review } from '@/components/reports/Gstr1Review';
import { downloadPDF, downloadCSV, downloadXLSX, downloadJSON } from '@/utils/export';
import { sendWhatsAppReminder } from '@/utils/whatsapp';

const groups = [
  { title: 'Financial Statements', tabs: [
    { type: 'pnl', label: 'Profit & Loss', icon: TrendingUp },
    { type: 'balance_sheet', label: 'Balance Sheet', icon: Scale },
    { type: 'cash_flow', label: 'Cash Flow', icon: RefreshCw },
  ] },
  { title: 'Tax and Registers', tabs: [
    { type: 'gst', label: 'GST Summary', icon: FileCode },
    { type: 'sales_register', label: 'Sales Register', icon: FileText },
    { type: 'purchase_register', label: 'Purchase Register', icon: FileSpreadsheet },
    { type: 'tax_summary', label: 'Tax Rate Summary', icon: PieChart },
  ] },
  { title: 'Party Accounts', tabs: [
    { type: 'party_ledger', label: 'Party Ledger', icon: Users },
    { type: 'receivables_aging', label: 'Receivables Aging', icon: Clock },
    { type: 'payables_aging', label: 'Payables Aging', icon: Clock },
  ] },
  { title: 'Operations and Stock', tabs: [
    { type: 'day_book', label: 'Day Book', icon: Bookmark },
    { type: 'expense_category', label: 'Expense Breakdown', icon: PieChart },
    { type: 'stock', label: 'Stock Valuation', icon: Package },
    { type: 'dead_stock', label: 'Dead Stock', icon: AlertCircle },
  ] },
] as const;

const pageSize = 12;
const CashForecast = dynamic(() => import('@/components/reports/CashForecast'), {
  loading: () => <p role="status">Preparing cash forecast…</p>,
});

const inputClass = 'rounded-lg border border-white/10 bg-[#111] px-3 py-2 text-xs text-white focus:outline-none focus:border-[#33D17A] disabled:opacity-40 [color-scheme:dark]';

export default function ReportsPage() {
  const { profile, user, businessId, isOwner } = useAuth();
  const { transactions, access: transactionAccess, isLoading: txLoading } = useTransactionStore();
  const { items, isLoading: inventoryLoading, dataReady, canViewInventory, canViewParties } = useMasterDataStore();
  const { parties } = usePartyBalances();
  const { expenses, businessId: expenseBusiness, expensesReady, isLoading: expensesLoading } = useExpenseStore();
  const { movements, visibility } = useOperationalCashFlow();
  const { accounts, businessId: accountBusiness, accountsReady, isLoading: bankingLoading } = useBankStore();
  const saveSnapshot = useReportStore(state => state.saveSnapshot);
  const addNotification = useNotificationStore(state => state.addNotification);

  const initialView = useSearchParams().get('view');
  const [forecastOpen, setForecastOpen] = useState(initialView === 'forecast');
  const [activeTab, setActiveTab] = useState<ReportTab>(initialView === 'day_book' ? 'day_book'
    : initialView === 'receivables_aging' || initialView === 'payables_aging' ? initialView : 'pnl');
  const today = useBookToday();
  const [applied, setApplied] = useState<ReportFilters>(() => {
    const now = new Date(today + 'T12:00:00');
    if (initialView === 'day_book') {
      const day = format(now, 'yyyy-MM-dd');
      return { start: day, end: day, partyId: 'all', itemId: 'all' };
    }
    return { start: format(startOfMonth(now), 'yyyy-MM-dd'), end: format(endOfMonth(now), 'yyyy-MM-dd'), partyId: 'all', itemId: 'all' };
  });
  const [filters, setFilters] = useState(applied);
  const [agingDate, setAgingDate] = useState<string>();
  const [agingAsOf, setAgingAsOf] = useState<string>();
  const [page, setPage] = useState(1);
  const [ledgerParty, setLedgerParty] = useState('');
  const [showExport, setShowExport] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filterError, setFilterError] = useState('');

  const isLoading = txLoading || inventoryLoading || expensesLoading || bankingLoading;
  const balanceTab = activeTab === 'balance_sheet';
  const stockTab = activeTab === 'stock' || activeTab === 'dead_stock';
  const agingTab = activeTab === 'receivables_aging' || activeTab === 'payables_aging';
  const useStart = !balanceTab && !stockTab && !agingTab;
  const useEnd = !balanceTab && !stockTab;
  const useParty = !balanceTab && !stockTab;
  const useItem = !balanceTab && !agingTab && activeTab !== 'party_ledger';
  const reportRange = useMemo(() => {
    if (!agingTab || !agingAsOf) return applied;
    return { ...applied, end: agingAsOf, start: applied.start <= agingAsOf ? applied.start : agingAsOf };
  }, [agingTab, agingAsOf, applied]);
  const resolvedParty = ledgerParty || parties.find(row => row.balanceAvailable !== false)?.id || '';
  const availability = useMemo(() => ({
    sales: visibility.inflows,
    purchases: visibility.purchases,
    expenses: expensesReady,
    inventory: dataReady && canViewInventory,
    parties: dataReady && canViewParties,
    banking: accountsReady,
  }), [visibility, expensesReady, dataReady, canViewInventory, canViewParties, accountsReady]);

  const model = useMemo(() => buildFinancialReports({
    transactions, expenses, items, parties, accounts, movements, availability,
  }, reportRange, today, resolvedParty), [transactions, expenses, items, parties, accounts, movements, availability, reportRange, today, resolvedParty]);
  const dataset = useMemo(() => createReportDataset(activeTab, model, reportRange, today, availability, {
    party: parties.find(row => row.id === applied.partyId)?.name,
    item: items.find(row => row.id === applied.itemId)?.name,
  }), [activeTab, model, reportRange, today, availability, parties, items, applied.partyId, applied.itemId]);
  const pages = Math.max(1, Math.ceil(dataset.rows.length / pageSize));
  const currentPage = Math.min(page, pages);
  const agingRows = model.aging.filter(row => activeTab === 'receivables_aging' ? row.balance < 0 : row.balance > 0);
  const scopeNote = balanceTab ? 'Uses current cash, inventory, and ledger balances. GST is estimated from recorded invoices and bills.'
    : activeTab === 'dead_stock' ? 'Current stock with no posted sale in the last 30 days.'
    : stockTab ? 'Uses current inventory. Only the item filter applies.'
    : agingTab ? 'Includes outstanding entries through the end date.'
    : activeTab === 'party_ledger' ? 'Uses all activity for the selected party within the period.' : '';

  function editFilter(key: keyof ReportFilters, value: string) {
    setFilters(state => ({ ...state, [key]: value }));
    setFilterError('');
  }

  function applyFilters() {
    if (agingTab) {
      const cutoff = agingDate ?? agingAsOf ?? applied.end;
      if (!cutoff) {
        setFilterError('Choose a valid end date.');
        return;
      }
      setAgingAsOf(cutoff);
      setAgingDate(undefined);
      setApplied(state => ({ ...state, partyId: filters.partyId }));
      setFilterError('');
      setPage(1);
      return;
    }
    const next = {
      start: useStart ? filters.start : applied.start, end: useEnd ? filters.end : applied.end,
      partyId: useParty ? filters.partyId : applied.partyId, itemId: useItem ? filters.itemId : applied.itemId,
    };
    if (!next.end || (useStart && (!next.start || next.start > next.end))) {
      setFilterError('Choose a valid reporting period.');
      return;
    }
    setApplied(next);
    setFilterError('');
    setPage(1);
  }

  async function exportReport(type: 'pdf' | 'csv' | 'xlsx') {
    if (isLoading) return;
    setShowExport(false);
    const headers = dataset.columns.map(column => column.label);
    const title = `${dataset.title} ${balanceTab || stockTab ? today : agingTab ? reportRange.end : `${applied.start} to ${applied.end}`}`;
    try {
      if (type === 'pdf') {
        const rows = dataset.rows.map(row => Object.fromEntries(dataset.columns.map((column, index) =>
          [column.label, reportCellText(row[index], column, 'Rs. ')])));
        const context: Record<string, string> = { Scope: dataset.scope };
        if (dataset.notice) context.Status = dataset.notice;
        downloadPDF(dataset.title, headers.map(label => ({ header: label, dataKey: label })), rows, context);
      } else if (type === 'csv') {
        downloadCSV(title, reportExportRows(dataset), headers);
      } else {
        await downloadXLSX(title, reportExportRows(dataset), headers);
      }
    } catch {
      addNotification('Could not export the selected report.', 'error');
    }
  }

  async function saveReport() {
    if (!businessId || !user || saving || isLoading) return;
    if (new TextEncoder().encode(JSON.stringify(dataset)).length > 750000) {
      addNotification('This report is too large to save as a snapshot. Export it to keep the full report.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await saveSnapshot({
        businessId, type: activeTab, name: `${dataset.title} - ${format(new Date(), 'MMM dd yyyy')}`,
        dateRange: balanceTab || stockTab ? { start: today, end: today }
          : { start: agingTab ? reportRange.end : applied.start, end: reportRange.end },
        filters: { partyId: useParty ? (activeTab === 'party_ledger' ? model.selectedParty?.id ?? applied.partyId : applied.partyId) : 'all',
          itemId: useItem ? applied.itemId : 'all' },
        data: { table: { ...dataset, rows: dataset.rows.map(cells => ({ cells })) } }, createdBy: user.uid,
      });
      addNotification('Private snapshot saved to Saved Reports.', 'success');
    } catch {
      addNotification('Failed to save snapshot.', 'error');
    } finally {
      setSaving(false);
    }
  }

  function exportBulk() {
    const reports = Object.fromEntries(groups.flatMap(group => group.tabs.map(({ type }) => [
      type, createReportDataset(type, model, reportRange, today, availability, {
        party: parties.find(row => row.id === applied.partyId)?.name,
        item: items.find(row => row.id === applied.itemId)?.name,
      }),
    ])));
    const { cash } = model;
    const pnl = reports.pnl.rows.map(row => row[1]);
    const balance = reports.balance_sheet.rows.map(row => row[1]);
    downloadJSON(`udyammitra_full_fy_package_${reportRange.start}_to_${reportRange.end}`, {
      businessInfo: { name: profile?.name || 'UdyamMitra Enterprise', period: `${reportRange.start} to ${reportRange.end}` },
      profitAndLoss: { sales: pnl[0], cogs: pnl[1], grossProfit: pnl[2], operatingExpenses: pnl[3],
        totalExpenses: typeof pnl[3] === 'number' && typeof pnl[4] === 'number' ? Number((pnl[3] + pnl[4]).toFixed(2)) : null, netProfit: pnl[5] },
      balanceSheet: { totalBankCashBalance: balance[0], totalStockValuation: balance[1], totalReceivables: balance[2],
        totalAssets: balance[3], totalPayables: balance[4], totalLiabilities: balance[6], ownerEquity: balance[7] },
      cashFlow: { cashInflows: cash.inflows, cashOutflows: cash.outflows, netCashFlow: cash.net },
      taxSummary: reportExportRows(reports.tax_summary),
      receivablesAging: reportExportRows(reports.receivables_aging),
      payablesAging: reportExportRows(reports.payables_aging),
      dayBookEntries: reportExportRows(reports.day_book),
      reports,
    });
    setShowExport(false);
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 pb-12 pt-4">
      <header className="flex flex-wrap items-start justify-between gap-4 print:hidden">
        <div><h1 className="text-3xl font-heading font-semibold text-white">Reports &amp; Compliance Hub</h1>
          <p className="mt-1 text-sm text-zinc-400">Financial statements, registers, and stock reports.</p></div>
        <div className="flex flex-wrap gap-2 text-xs font-semibold">
          <Link href="/reports/saved" className="flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2 text-white"><Bookmark className="h-4 w-4" /> Saved</Link>
          <Link href="/reports/gst" className="rounded-xl bg-white/5 px-4 py-2 text-white">GST workspace</Link>
          {isOwner && <Link href="/settings/workspace-data" className="rounded-xl bg-white/5 px-4 py-2 text-white">Scheduled exports</Link>}
          {isOwner && <Link href="/reports/performance" className="rounded-xl bg-emerald-400/10 px-4 py-2 text-emerald-300">Profitability</Link>}
          {isOwner && <Link href="/reports/history" className="rounded-xl bg-white/5 px-4 py-2 text-emerald-400">Financial history</Link>}
          <button onClick={saveReport} disabled={isLoading || saving} className="flex items-center gap-2 rounded-xl bg-white/5 px-4 py-2 text-emerald-400 disabled:opacity-50"><Save className="h-4 w-4" /> Snapshot</button>
          <div className="relative">
            <button onClick={() => setShowExport(value => !value)} aria-expanded={showExport} disabled={isLoading}
              className="flex items-center gap-2 rounded-xl bg-[#33D17A] px-4 py-2 text-[#062E1B] disabled:opacity-50"><Download className="h-4 w-4" /> Export Options</button>
            {showExport && <div className="absolute right-0 z-40 mt-2 w-56 rounded-xl border border-white/10 bg-[#111310] p-1 shadow-xl">
              <button onClick={() => exportReport('pdf')} className="block w-full rounded-lg px-3 py-2 text-left text-white hover:bg-white/5">Export as PDF</button>
              <button onClick={() => exportReport('csv')} className="block w-full rounded-lg px-3 py-2 text-left text-white hover:bg-white/5">Export as CSV</button>
              <button onClick={() => exportReport('xlsx')} className="block w-full rounded-lg px-3 py-2 text-left text-white hover:bg-white/5">Export as Excel (.xlsx)</button>
              <button onClick={exportBulk} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-emerald-400 hover:bg-white/5"><Layers className="h-4 w-4" /> Bulk Report Package (.json)</button>
            </div>}
          </div>
        </div>
      </header>
      {isOwner && businessId && <section className="min-w-0 rounded-2xl border border-emerald-400/20 bg-[#111512] p-4 sm:p-6 print:hidden">
        <button type="button" aria-expanded={forecastOpen} onClick={() => setForecastOpen(value => !value)}
          className="flex min-h-11 w-full items-center justify-between gap-3 text-left font-semibold text-emerald-300">
          Cash flow forecast <span aria-hidden="true">{forecastOpen ? '−' : '+'}</span>
        </button>
        {forecastOpen && (transactionAccess?.businessId === businessId && visibility.inflows && visibility.outflows &&
          expenseBusiness === businessId && accountBusiness === businessId && accountsReady
          ? <CashForecast key={businessId} {...{ businessId, today, transactions, movements, expenses, accounts }} />
          : <p role="status">{isLoading ? 'Loading balances…' : 'All cash accounts, expenses and transactions are required. Reload to retry.'}</p>)}
      </section>}
      {isOwner && businessId && <FinancialHealth key={businessId} businessId={businessId} />}

      <div className="flex flex-col items-start gap-6 lg:flex-row">
        <nav aria-label="Reports" className="w-full shrink-0 space-y-4 rounded-2xl border border-white/5 bg-[#0A0A0A] p-3 lg:w-56 print:hidden">
          {groups.map(group => <div key={group.title} className="space-y-1">
            <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">{group.title}</p>
            {group.tabs.map(({ type, label, icon: Icon }) => (
              <button key={type} aria-pressed={activeTab === type} onClick={() => { setActiveTab(type); setPage(1); setFilterError(''); }}
                className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold ${activeTab === type ? 'bg-emerald-500/15 text-emerald-400' : 'text-zinc-400 hover:bg-white/5 hover:text-white'}`}>
                <Icon className="h-4 w-4" />{label}
              </button>
            ))}
          </div>)}
        </nav>

        <div className="w-full min-w-0 flex-1 space-y-5">
          {(useEnd || useParty || useItem) && <div className="space-y-3 rounded-xl border border-white/5 bg-[#0A0A0A] p-4 print:hidden">
            <div className="flex flex-wrap items-center gap-2">
              <Filter className="h-4 w-4 text-zinc-400" />
              {useStart && <input type="date" aria-label="Start date" className={inputClass} value={filters.start} onChange={event => editFilter('start', event.target.value)} />}
              {useEnd && <input type="date" aria-label="End date" className={inputClass} value={agingTab ? agingDate ?? agingAsOf ?? applied.end : filters.end}
                onChange={event => {
                  if (agingTab) { setAgingDate(event.target.value); setFilterError(''); }
                  else editFilter('end', event.target.value);
                }} />}
              {useParty && <select aria-label="Filter by party" className={inputClass} value={filters.partyId} onChange={event => editFilter('partyId', event.target.value)}>
                <option value="all">All parties</option>
                {parties.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>}
              {useItem && <select aria-label="Filter by item" className={inputClass} value={filters.itemId} onChange={event => editFilter('itemId', event.target.value)}>
                <option value="all">All items</option>
                {items.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>}
              <button onClick={applyFilters} className="flex items-center gap-1 rounded-lg bg-[#33D17A] px-3 py-2 text-xs font-bold text-[#062E1B]">
                <CheckCircle2 className="h-4 w-4" /> Apply Filters
              </button>
            </div>
            {filterError && <p role="alert" className="text-sm text-red-300">{filterError}</p>}
          </div>}

          {isLoading ? <p className="p-8 text-center text-zinc-400">Loading reports…</p> : (
            <section className="overflow-hidden rounded-2xl border border-white/5 bg-[#0A0A0A]">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/5 p-5">
                <div><h2 className="text-xl font-heading font-semibold text-white">{dataset.title}</h2>
                  <p className="mt-1 text-xs text-zinc-400">{dataset.scope}</p>
                  {scopeNote && <p className="mt-1 text-xs text-zinc-500">{scopeNote}</p>}</div>
                {activeTab === 'party_ledger' && applied.partyId === 'all' && (
                  <select aria-label="Ledger party" className={inputClass} value={resolvedParty} onChange={event => { setLedgerParty(event.target.value); setPage(1); }}>
                    {parties.filter(row => row.balanceAvailable !== false).map(row => <option key={row.id} value={row.id}>{row.name} ({row.type.toUpperCase()})</option>)}
                  </select>
                )}
              </div>
              <ReportTable table={dataset} from={(currentPage - 1) * pageSize} limit={pageSize} renderAction={agingTab ? index => {
                const row = agingRows[index];
                return row?.party.phone && <button title="Send WhatsApp Reminder" aria-label={`Send WhatsApp reminder to ${row.party.name}`}
                  onClick={() => sendWhatsAppReminder(row.party.name, row.party.phone, row.totalOutstanding)} className="text-emerald-400">
                  <MessageCircle className="h-4 w-4" />
                </button>;
              } : undefined} />
              {pages > 1 && <div className="flex items-center justify-between border-t border-white/10 p-4 text-sm text-zinc-400">
                <span>Page {currentPage} of {pages}</span>
                <div className="flex gap-2">
                  <button aria-label="Previous page" disabled={currentPage <= 1} className="rounded bg-white/5 p-1 disabled:opacity-40" onClick={() => setPage(currentPage - 1)}><ChevronLeft /></button>
                  <button aria-label="Next page" disabled={currentPage >= pages} className="rounded bg-white/5 p-1 disabled:opacity-40" onClick={() => setPage(currentPage + 1)}><ChevronRight /></button>
                </div>
              </div>}
            </section>
          )}
          {activeTab === 'gst' && !txLoading && businessId && (
            availability.sales && transactionAccess?.businessId === businessId
              ? <Gstr1Review key={businessId} initialMonth={applied.end.slice(0, 7)} transactions={transactions} parties={parties} />
              : <p className="text-sm text-zinc-400">Posted sales records are unavailable for GSTR-1 review.</p>
          )}

          {!isLoading && activeTab === 'pnl' && availability.sales && (
            <section aria-label="Sales reconciliation" className="rounded-2xl border border-white/10 bg-zinc-950 p-5 text-sm text-zinc-300">
              <h3 className="font-semibold text-white">How sales reconcile</h3>
              <dl className="my-3 grid gap-3 sm:grid-cols-3">
                {([['Revenue after discounts', model.salesTotals.base], ['Output GST', model.salesTotals.tax],
                  ['Net invoiced sales', model.salesTotals.invoiced]] as const).map(([name, amount]) =>
                  <div key={name}><dt>{name}</dt><dd className="break-all text-lg font-semibold text-white">
                    {reportCellText(amount, { label: name, format: 'money' })}</dd></div>)}
              </dl>
              <p>Credit notes reduce sales. Profit uses revenue before GST. Cash flow follows actual payments.</p>
              {!!model.salesTotals.conflicts && <p className="mt-2 text-amber-300">{model.salesTotals.conflicts} document(s) need review. Check subtotals, tax and invoice totals in the Sales Register.</p>}
              {!!model.quality.review && <p className="mt-2 text-amber-300">Provisional profit. Check missing or zero costs and unmatched invoice lines.</p>}
              {availability.expenses && model.quality.invalid && <p role="alert">Profit unavailable. Check recorded sales and expenses.</p>}
            </section>
          )}
          {!isLoading && activeTab === 'pnl' && availability.sales && availability.expenses && !model.quality.invalid && (
            <section className="rounded-2xl border border-white/5 bg-[#0A0A0A] p-5">
              <h3 className="mb-4 font-semibold text-white">Profit Breakdown</h3>
              <div className="h-[250px] min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={[
                    { name: 'Sales', amount: model.pnl.revenue }, { name: 'Cost of sales', amount: model.pnl.cogs },
                    { name: 'Expenses', amount: (model.pnl.operating ?? 0) + (model.pnl.losses ?? 0) }, { name: 'Net profit', amount: model.pnl.net },
                  ]}>
                    <CartesianGrid stroke="#282828" vertical={false} /><XAxis dataKey="name" /><YAxis />
                    <Tooltip /><Bar dataKey="amount" fill="#33D17A" maxBarSize={60} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
