'use client';

import { useInvoicePages } from '@/hooks/useInvoicePages';
import Link from 'next/link';
import { usePermission } from '@/hooks/useAuth';
import NumberFlow from '@number-flow/react';
import { Plus, Search, FileDiff } from 'lucide-react';
import { format } from 'date-fns';

export default function PurchaseOrdersPage() {
  const list = useInvoicePages('orders');
  const canEditPurchases = usePermission('purchases', 'edit');
  const filteredOrders = list.rows;

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-12 w-full pt-4">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-heading font-semibold tracking-tight text-white leading-tight">Purchase Orders (PO)</h1>
          <p className="text-sm font-medium text-zinc-400 mt-1">Track and manage orders placed with vendors.</p>
        </div>
        {canEditPurchases && <Link
          href="/purchases/orders/new"
          className="flex items-center gap-2 bg-brand-primary text-black font-heading font-semibold px-4 py-2.5 rounded-xl hover:bg-brand-primary/90 transition-all active:scale-[0.98] shadow-sm"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" /> Create PO
        </Link>}
      </div>

      <div className="bg-[#0A0A0A] rounded-2xl shadow-sm border border-white/[0.04] overflow-hidden">
        <div className="p-5 border-b border-white/[0.04] flex items-center gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500 h-4 w-4" />
            <input
              type="text"
              placeholder="Search by PO # or Vendor Name..."
              value={list.search}
              onChange={(e) => list.changeSearch(e.target.value)}
              className="w-full pl-11 pr-4 py-2.5 bg-white/[0.02] border border-white/[0.04] rounded-full text-sm font-medium text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-brand-primary/50 transition-colors"
            />
          </div>
        </div>

        {list.failed ? <button className="p-6 underline" onClick={list.retry}>Could not load orders. Retry</button> : list.loading ? (
          <div className="p-12 text-center text-zinc-500 font-medium">Loading orders...</div>
        ) : filteredOrders.length === 0 ? (
          <div className="p-16 text-center text-zinc-500 font-medium">
            <p className="mb-3">{list.more ? 'No matches in this batch. Continue to the next page.' : 'No purchase orders found.'}</p>
            {canEditPurchases && !list.search && <Link href="/purchases/orders/new" className="text-brand-primary font-semibold hover:text-brand-primary/80 transition-colors inline-block text-sm">
              Create your first PO
            </Link>}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-transparent text-zinc-500 font-semibold tracking-[0.2em] font-mono uppercase text-[9px] border-b border-white/[0.04]">
                <tr>
                  <th className="px-6 py-4">Date</th>
                  <th className="px-6 py-4">PO No</th>
                  <th className="px-6 py-4">Vendor Name</th>
                  <th className="px-6 py-4 text-right">Value Amount</th>
                  <th className="px-6 py-4 text-center">Status</th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {filteredOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-6 py-4 text-zinc-400 font-medium">
                      {format(new Date(order.date), 'dd MMM yyyy')}
                    </td>
                    <td className="px-6 py-4 font-semibold text-white">
                      <Link className="hover:text-brand-primary hover:underline" href={`/purchases/orders/${encodeURIComponent(order.id)}`}>{order.number}</Link>
                    </td>
                    <td className="px-6 py-4 font-semibold text-white">
                      {order.partyName}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="font-semibold text-white flex items-center justify-end">
                        <span>₹</span><NumberFlow value={order.grandTotal} format={{ maximumFractionDigits: 2 }} />
                      </div>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <span className={`inline-flex py-1 px-2.5 rounded border text-[9px] font-semibold uppercase tracking-[0.2em] font-mono
                        ${order.status === 'fully_billed' ? 'bg-brand-primary/10 text-brand-primary border-brand-primary/20' :
                          order.status === 'partially_billed' ? 'bg-orange-500/10 text-orange-400 border-orange-500/20' :
                            order.status === 'cancelled' ? 'bg-red-500/10 text-red-500 border-red-500/20' :
                              'bg-blue-500/10 text-blue-400 border-blue-500/20'}
                      `}>
                        {order.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <Link href={`/purchases/orders/${encodeURIComponent(order.id)}`} aria-label={`View order ${order.number}`}
                        className="inline-flex items-center gap-1 text-brand-primary hover:underline">
                        <FileDiff className="h-4 w-4" aria-hidden="true" /> View order
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!list.loading && (list.page > 0 || list.more) && <nav aria-label="Order pages" className="flex justify-end gap-5 p-4">
          <button disabled={!list.page} className="disabled:opacity-40" onClick={() => list.move(false)}>Previous</button>
          <button disabled={!list.more} className="disabled:opacity-40" onClick={() => list.move(true)}>Next</button>
        </nav>}
      </div>
    </div>
  );
}
