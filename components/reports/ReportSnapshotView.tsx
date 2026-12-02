'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { readPrivateReport, readSharedReport } from '@/store/useReportStore';
import type { ReportSnapshotViewData } from '@/types';
import { format, parseISO } from 'date-fns';
import { FileText, Calendar, Filter, PieChart, TrendingUp, Users, Package, Loader2 } from 'lucide-react';
import { ReportTable } from './ReportTable';

type ReportViewProps = { mode: 'shared' } | { mode: 'private'; businessId: string | null };

export function ReportSnapshotView(props: ReportViewProps) {
  const { id } = useParams<{ id: string }>();
  const { mode } = props;
  const businessId = props.mode === 'private' ? props.businessId : null;
  const key = JSON.stringify([mode, id, businessId]);
  const [result, setResult] = useState<{ key: string; snapshot: ReportSnapshotViewData | null }>();

  useEffect(() => {
    let canceled = false;
    const request = mode === 'shared' ? readSharedReport(id)
      : businessId ? readPrivateReport(id, businessId) : Promise.resolve(null);
    request.catch(() => null).then((snapshot) => {
      if (!canceled) setResult({ key, snapshot });
    });
    return () => { canceled = true; };
  }, [id, mode, businessId, key]);

  if (result?.key !== key) {
    return (
      <div className="min-h-screen bg-black flex flex-col items-center justify-center text-zinc-500">
        <Loader2 className="w-10 h-10 animate-spin text-brand-primary mb-4" />
        <p className="font-semibold tracking-widest font-mono uppercase text-sm">Loading Report...</p>
      </div>
    );
  }

  const { snapshot } = result;
  if (!snapshot) {
    return (
      <div className="min-h-screen bg-black flex flex-col items-center justify-center text-zinc-500 px-4 text-center">
        <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center mb-6">
          <FileText className="w-8 h-8 text-red-500" />
        </div>
        <h2 className="text-2xl font-bold text-white mb-2">Report Not Found</h2>
        <p className="max-w-md">This report is unavailable. Check the link or ask the owner for access.</p>
      </div>
    );
  }

  const { data, type } = snapshot;

  const renderIcon = () => {
    switch(type) {
      case 'pnl': return <TrendingUp className="w-6 h-6 text-brand-primary" />;
      case 'stock': return <PieChart className="w-6 h-6 text-brand-primary" />;
      case 'outstanding': return <FileText className="w-6 h-6 text-brand-primary" />;
      case 'sales_party': return <Users className="w-6 h-6 text-brand-primary" />;
      case 'sales_item': return <Package className="w-6 h-6 text-brand-primary" />;
      default: return <FileText className="w-6 h-6 text-brand-primary" />;
    }
  };

  return (
    <div className="min-h-screen bg-[#050505] text-white selection:bg-brand-primary/30 selection:text-brand-primary">
      {/* Header */}
      <header className="border-b border-white/[0.04] bg-[#0A0A0A] sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-6 py-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-brand-primary/10 border border-brand-primary/20 flex items-center justify-center">
              {renderIcon()}
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">{snapshot.name}</h1>
              <p className="text-xs font-mono font-semibold tracking-[0.2em] uppercase text-zinc-500 mt-1 flex gap-2">
                <span>UdyamMitra Financials</span> • <span>Generated {format(new Date(snapshot.createdAt), 'MMM dd, yyyy')}</span>
              </p>
            </div>
          </div>
          <div className="px-3 py-1.5 rounded bg-zinc-900 border border-zinc-800 text-xs font-mono uppercase tracking-widest text-zinc-400">
            Read-Only Snapshot
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8 space-y-8">
        
        {/* Filters Info */}
        <div className="bg-[#111] border border-white/5 p-4 rounded-xl flex flex-wrap gap-6 items-center">
          <div className="flex items-center gap-2 text-zinc-400">
            <Filter className="w-4 h-4" />
            <span className="text-xs font-bold uppercase tracking-wider">Applied Filters:</span>
          </div>
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-zinc-500" />
            <span className="text-sm font-semibold">{format(parseISO(snapshot.dateRange.start), 'MMM dd')} - {format(parseISO(snapshot.dateRange.end), 'MMM dd, yyyy')}</span>
          </div>
          {snapshot.filters?.partyId && snapshot.filters.partyId !== 'all' && (
            <div className="px-2 py-1 rounded bg-white/5 text-xs font-semibold">Party Specific</div>
          )}
          {snapshot.filters?.itemId && snapshot.filters.itemId !== 'all' && (
            <div className="px-2 py-1 rounded bg-white/5 text-xs font-semibold">Item Specific</div>
          )}
        </div>

        {/* Content based on type */}
        {data.table && (
          <section className="overflow-hidden rounded-2xl border border-white/5 bg-[#0A0A0A]">
            <div className="border-b border-white/5 p-5">
              <h2 className="text-xl font-semibold">{data.table.title}</h2>
              <p className="mt-1 text-sm text-zinc-400">{data.table.scope}</p>
            </div>
            <ReportTable table={{ ...data.table, rows: data.table.rows.map(row => row.cells) }} />
          </section>
        )}
        {!data.table && type === 'pnl' && (
          <div className="grid md:grid-cols-2 gap-8">
             <div className="bg-[#0A0A0A] p-8 rounded-2xl border border-white/[0.04] shadow-sm space-y-8">
                <div>
                  <h2 className="text-xl font-heading font-semibold text-white">Income Statement Snapshot</h2>
                </div>
                <div className="space-y-4">
                  <div className="flex justify-between items-center py-2.5 border-b border-white/[0.04]">
                    <span className="text-zinc-400 font-medium text-sm">Total Sales Revenue</span>
                    <span className="font-semibold text-white text-base">₹{Number(data.sales ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between items-center py-2.5 border-b border-white/[0.04]">
                    <span className="text-zinc-400 font-medium text-sm">Cost of Goods Sold (COGS)</span>
                    <span className="font-semibold text-white text-base">₹{Number(data.cogs ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between items-center py-5 border-b border-white/[0.08]">
                    <span className="font-semibold text-white text-sm tracking-wider uppercase font-mono">Gross Profit</span>
                    <span className={`font-semibold text-xl ${(data.grossProfit ?? 0) >= 0 ? 'text-brand-primary' : 'text-red-500'}`}>
                      ₹{Number(data.grossProfit ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-2.5 border-b border-white/[0.04]">
                    <span className="text-zinc-400 font-medium text-sm">Operating Expenses</span>
                    <span className="font-semibold text-white text-base">₹{Number(data.operatingExpenses || data.totalExpenses || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                  </div>
                  {(data.totalInventoryLoss || 0) > 0 && (
                    <div className="flex justify-between items-center py-2.5 border-b border-white/[0.04]">
                      <span className="text-red-400/80 font-medium text-sm">Inventory Loss (Damaged/Expired)</span>
                      <span className="font-semibold text-red-500 text-base">₹{Number(data.totalInventoryLoss ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center py-5">
                    <span className="font-black text-white text-lg tracking-wider uppercase font-mono">Net Profit</span>
                    <span className={`font-black text-3xl ${(data.netProfit ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-500'}`}>
                      ₹{Number(data.netProfit ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              </div>
          </div>
        )}

        {!data.table && type === 'outstanding' && (
           <div className="bg-[#0A0A0A] p-6 rounded-2xl border border-white/[0.04] shadow-sm space-y-8">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="p-6 bg-blue-500/10 border border-blue-500/20 rounded-2xl">
                  <p className="text-[9px] text-blue-400 font-mono font-semibold tracking-[0.2em] uppercase">Total Receivables</p>
                  <p className="text-2xl font-semibold text-blue-500 mt-2">₹{Number(data.totalReceivables ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
                </div>
                <div className="p-6 bg-orange-500/10 border border-orange-500/20 rounded-2xl">
                  <p className="text-[9px] text-orange-400 font-mono font-semibold tracking-[0.2em] uppercase">Total Payables</p>
                  <p className="text-2xl font-semibold text-orange-500 mt-2">₹{Number(data.totalPayables ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
                </div>
              </div>
           </div>
        )}

        {!data.table && type === 'sales_party' && data.salesByParty && (
          <div className="bg-[#0A0A0A] rounded-2xl border border-white/[0.04] shadow-sm overflow-hidden">
              <div className="p-6 border-b border-white/[0.04]">
                 <h2 className="text-xl font-heading font-semibold text-white">Sales by Retailer (Top 50)</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left font-medium">
                  <thead className="bg-[#111] text-[9px] uppercase font-mono font-semibold tracking-[0.2em] text-zinc-500 border-b border-white/[0.04]">
                    <tr>
                      <th className="px-6 py-4">Retailer Name</th>
                      <th className="px-6 py-4 text-center">Invoices count</th>
                      <th className="px-6 py-4 text-right">Total Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {data.salesByParty.map((party, idx: number) => (
                      <tr key={idx} className="hover:bg-white/[0.02] transition-colors group">
                        <td className="px-6 py-4 font-semibold text-white text-sm">{party.name}</td>
                        <td className="px-6 py-4 text-center text-zinc-400 font-semibold text-sm">{party.invoices}</td>
                        <td className="px-6 py-4 text-right font-semibold text-white text-sm">₹{Number(party.total).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
          </div>
        )}

        {!data.table && type === 'sales_item' && data.salesByItem && (
          <div className="bg-[#0A0A0A] rounded-2xl border border-white/[0.04] shadow-sm overflow-hidden">
              <div className="p-6 border-b border-white/[0.04]">
                 <h2 className="text-xl font-heading font-semibold text-white">Sales by Item (Top 50)</h2>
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
                    {data.salesByItem.map((item, idx: number) => (
                      <tr key={idx} className="hover:bg-white/[0.02] transition-colors group">
                        <td className="px-6 py-4 font-semibold text-white text-sm">{item.name}</td>
                        <td className="px-6 py-4 text-center text-zinc-400 font-semibold text-sm">{item.quantity}</td>
                        <td className="px-6 py-4 text-right font-semibold text-white text-sm">₹{Number(item.revenue).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
          </div>
        )}

        {!data.table && !['pnl', 'outstanding', 'sales_party', 'sales_item'].includes(type) && (
          <p className="text-sm text-zinc-400">This older snapshot has no saved rows for this report.</p>
        )}
      </main>
    </div>
  );
}
