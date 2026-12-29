'use client';

import { Suspense, useDeferredValue, useMemo, useState } from 'react';
import { TablePagination } from '@/components/ui/TablePagination';
import { pageWindow } from '@/lib/workspace/pagination';
import Link from 'next/link';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { ChatAssistant } from '@/components/ai/ChatAssistant';
import { usePermission } from '@/hooks/useAuth';
import { Item } from '@/types';
import NumberFlow from '@number-flow/react';
import { Plus, Search, Edit, Trash2, X, AlertTriangle, ArrowRightLeft, Upload } from 'lucide-react';
import { GodownManager } from '@/components/inventory/GodownManager';
import { StockTransferForm } from '@/components/inventory/StockTransferForm';
import { useNotificationStore } from '@/store/useNotificationStore';
import { useRouter, useSearchParams } from 'next/navigation';
import { useStockSubmission } from '@/hooks/useStockSubmission';
import { catalogSearch, stockViews, matchesStock, stockIssue, type StockView } from '@/lib/inventory/search';
import { stockAt } from '@/lib/inventory/stock';
import { itemDisplayName } from '@/lib/inventory/catalog';
import { itemCatalogColumns, itemCatalogRows } from '@/lib/import/itemRows';
import { downloadXLSX } from '@/utils/export';
import { scheduleDay } from '@/lib/recurring/schedule';
import { AlternateQuantity } from '@/components/inventory/AlternateQuantity';

import dynamic from 'next/dynamic';

const StockMonitor = dynamic(() => import('@/components/inventory/StockMonitor'), {
  loading: () => <p role="status">Loading stock monitor…</p>,
});

type InventoryTab = 'monitor' | 'items' | 'godowns' | 'transfers';

export default function InventoryPage() {
  return <Suspense fallback={<p className="p-8 text-zinc-400">Loading inventory…</p>}><InventoryRoute /></Suspense>;
}

function InventoryRoute() {
  const record = useSearchParams().get('record');
  return <InventoryList key={record ?? ''} record={record} />;
}

function InventoryList({ record }: { record: string | null }) {
  const { businessId, items, godowns, isLoading, dataReady, fetchData, deleteItem } = useMasterDataStore();
  const { submitStock, saving: isAdjusting } = useStockSubmission();
  const sales = usePermission('sales');
  const inventory = usePermission('inventory');
  const canMonitor = sales && inventory && businessId;
  const canUseAI = usePermission('aiTools');
  const canEditInventory = usePermission('inventory', 'edit');
  const { addNotification } = useNotificationStore();
  const router = useRouter();

  
  const [activeTab, setActiveTab] = useState<InventoryTab>('items');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(0);
  const [today] = useState(() => scheduleDay(Date.now(), 'Asia/Kolkata'));

  // Adjustment Modal State
  const [isAdjModalOpen, setIsAdjModalOpen] = useState(false);
  const [adjustingItemId, setAdjustingItemId] = useState<string | null>(null);
  const adjustingItem = adjustingItemId ? items.find(({ id }) => id === adjustingItemId) : undefined;
  const [adjustmentError, setAdjustmentError] = useState('');
  const [countRevision, setCountRevision] = useState(0);
  const [view, setView] = useState<StockView>('all');
  const [adjMode, setAdjMode] = useState<'relative' | 'absolute'>('relative');
  const [adjType, setAdjType] = useState<'add' | 'reduce'>('add');
  const [adjQty, setAdjQty] = useState(1);
  const [absoluteQty, setAbsoluteQty] = useState(0);
  const [adjReason, setAdjReason] = useState('Stock Check');
  const [adjNotes, setAdjNotes] = useState('');
  const [adjGodownId, setAdjGodownId] = useState('');

  const godownNames = useMemo(() => new Map(godowns.map(g => [g.id, g.name])), [godowns]);
  const query = useDeferredValue(searchTerm);
  const searching = !!query.trim() && !record;
  const search = useMemo(() => searching ? catalogSearch(items) : null, [items, searching]);
  const filteredItems = useMemo(() => {
    if (record) return items.filter(item => item.id === record);
    const rows = search ? search(query) : items;
    return view === 'all' ? rows : rows.filter(item => matchesStock(item, view, today, godownNames));
  }, [items, record, search, query, view, today, godownNames]);
  const range = pageWindow(filteredItems.length, page);

  const openAdjModal = (item: Item, initialType?: 'add' | 'reduce') => {
    try { stockAt(item, ''); } catch {
      addNotification('Invalid stock quantity. Review the item before adjusting.', 'error');
      return;
    }
    setAdjustmentError('');
    setCountRevision(item.stockRevision ?? 0);
    setAdjustingItemId(item.id);
    setAdjMode('relative');
    setAdjType(initialType || 'add');
    setAdjQty(1);
    const initialGodownId = godowns.length > 0 ? godowns[godowns.findIndex(g => g.isDefault)]?.id || godowns[0].id : '';
    setAdjGodownId(initialGodownId);
    setAbsoluteQty(stockAt(item, initialGodownId));
    setAdjReason('Stock Check');
    setAdjNotes('');
    setIsAdjModalOpen(true);
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustingItem || !canEditInventory) return;
    try {
      setAdjustmentError('');
      const saved = await submitStock({
        ...(adjMode === 'absolute' ? { expectedRevision: countRevision } : {}),
        kind: 'adjust', itemId: adjustingItem.id, reason: adjReason, notes: adjNotes,
        change: {
          type: adjMode === 'absolute' ? 'set' : adjType,
          quantity: adjMode === 'absolute' ? absoluteQty : adjQty,
          godownId: adjGodownId,
        },
      });
      if (!saved) return;
      setIsAdjModalOpen(false);
      addNotification('Stock adjusted successfully', 'success');
    } catch (error) {
      setAdjustmentError(error instanceof Error ? error.message : 'Failed to adjust stock.');
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (confirm(`Are you sure you want to delete ${name}?`)) {
      try {
        await deleteItem(id);
        addNotification(`Item ${name} deleted successfully`, 'success');
      } catch (error) {
        addNotification(error instanceof Error ? error.message : 'Could not delete the item.', 'error');
      }
    }
  };

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto pb-12 w-full pt-4">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="flex items-center gap-4">
            <h1 className="text-3xl font-heading font-semibold tracking-tight text-white leading-tight">Inventory</h1>
            {canUseAI && <ChatAssistant inline />}
          </div>
          <p className="text-sm font-medium text-zinc-400 mt-1">Manage your products, services, godowns, and stock levels.</p>
        </div>
        {activeTab === 'items' && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={isLoading} aria-label="Refresh inventory" onClick={() => void fetchData()}
              className="min-h-11 rounded-xl border border-white/15 px-4 text-sm text-white disabled:opacity-50">Refresh</button>
            <button type="button" disabled={!dataReady || isLoading || query !== searchTerm || !filteredItems.length}
              onClick={() => void downloadXLSX('Inventory catalog', itemCatalogRows(filteredItems), itemCatalogColumns).catch(() =>
                addNotification('Could not export the catalog.', 'error'))}
              className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
              Export catalog XLSX
            </button>
            {canEditInventory && <>
            <button
              onClick={() => router.push('/inventory/import')}
              className="flex items-center gap-2 bg-white/[0.05] hover:bg-white/[0.08] text-white font-heading font-semibold px-4 py-2.5 rounded-xl border border-white/[0.08] transition-all active:scale-[0.98] shadow-sm text-sm"
            >
              <Upload className="h-4 w-4" /> Import Items
            </button>
            <button
              onClick={() => router.push('/inventory/new')}
              className="flex items-center gap-2 bg-brand-primary text-black font-heading font-semibold px-4 py-2.5 rounded-xl hover:bg-brand-primary/90 transition-all active:scale-[0.98] shadow-sm"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" /> Add Item
            </button>
            </>}
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-2 sm:flex border-b border-white/[0.04]">
        <button
          onClick={() => setActiveTab('items')}
          className={`px-2 sm:px-4 py-3 font-semibold text-sm border-b-2 transition-colors ${activeTab === 'items' ? 'border-brand-primary text-brand-primary' : 'border-transparent text-zinc-500 hover:text-white hover:border-white/[0.04]'
            }`}
        >
          Items & Stock
        </button>
        {canMonitor && <button type="button" onClick={() => setActiveTab('monitor')}
          aria-pressed={activeTab === 'monitor'}
          className={`px-2 sm:px-4 py-3 font-semibold text-sm border-b-2 ${activeTab === 'monitor' ? 'border-brand-primary text-brand-primary' : 'border-transparent text-zinc-400 hover:text-white'}`}>
          Stock monitor
        </button>}
        <button
          onClick={() => setActiveTab('godowns')}
          className={`px-2 sm:px-4 py-3 font-semibold text-sm border-b-2 transition-colors ${activeTab === 'godowns' ? 'border-brand-primary text-brand-primary' : 'border-transparent text-zinc-500 hover:text-white hover:border-white/[0.04]'
            }`}
        >
          Godowns
        </button>
        {canEditInventory && (
          <button
            onClick={() => setActiveTab('transfers')}
            className={`px-2 sm:px-4 py-3 font-semibold text-sm border-b-2 transition-colors ${activeTab === 'transfers' ? 'border-brand-primary text-brand-primary' : 'border-transparent text-zinc-500 hover:text-white hover:border-white/[0.04]'
              }`}
          >
            Stock Transfers
          </button>
        )}
      </div>

      {activeTab === 'monitor' && canMonitor && <StockMonitor key={businessId} businessId={businessId} godowns={godownNames} />}
      {activeTab === 'godowns' && <GodownManager />}

      {activeTab === 'transfers' && canEditInventory && (
        <div className="flex justify-center pt-8">
          <StockTransferForm />
        </div>
      )}

      {activeTab === 'items' && (
        <div className="bg-[#0A0A0A] rounded-2xl shadow-sm border border-white/[0.04] overflow-hidden">
          <div className="p-5 border-b border-white/[0.04] flex flex-wrap items-center gap-3">
            {record ? <Link href="/inventory" className="text-sm text-emerald-300 underline">Show all items</Link> : (
            <div className="relative w-full sm:flex-1 max-w-md">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500 h-4 w-4" />
              <input
                type="search" aria-label="Search inventory"
                placeholder="Search by item, variant, batch, or barcode"
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setPage(0); }}
                className="w-full pl-11 pr-4 py-2.5 bg-white/[0.02] border border-white/[0.04] rounded-full text-sm text-white focus:outline-none focus:ring-1 focus:ring-brand-primary/50 transition-all font-medium placeholder:text-zinc-500"
              />
            </div>
            )}
            {!record && <select aria-label="Filter inventory" value={view}
              onChange={e => { setView(e.target.value as StockView); setPage(0); }}
              className="min-h-11 max-w-full rounded-xl border border-white/15 bg-zinc-900 px-3 text-base text-white">
              {Object.entries(stockViews).map(([key, name]) => <option value={key} key={key}>{name}</option>)}
            </select>}
            {dataReady && !isLoading && <span role="status" className="text-sm text-zinc-400">{filteredItems.length} of {items.length} items</span>}
          </div>

          {!dataReady && !isLoading ? <p role="alert" className="p-6 text-amber-200">Inventory unavailable. Refresh inventory to try again.</p> : isLoading || query !== searchTerm ? (
            <div className="p-8 text-center text-zinc-500 font-medium">Loading inventory...</div>
          ) : filteredItems.length === 0 ? (
            <div className="p-16 text-center text-zinc-500">
              <p className="font-medium mb-3">No inventory items found.</p>
              {canEditInventory && !record && !items.length && <button onClick={() => router.push('/inventory/new')} className="text-brand-primary font-semibold hover:text-brand-primary/80 transition-colors inline-block text-sm">
                Add your first product or service
              </button>}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-medium">
                <thead className="bg-transparent text-[9px] uppercase font-mono font-semibold tracking-[0.2em] text-zinc-500 border-b border-white/[0.04]">
                  <tr>
                    <th className="px-6 py-4">Item Name</th>
                    <th className="px-6 py-4">Type</th>
                    <th className="px-6 py-4 text-right">Sale Price</th>
                    <th className="px-6 py-4 text-right">Purchase Price</th>
                    <th className="px-6 py-4 text-right">Current Stock</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {filteredItems.slice(range.start, range.end).map((item) => (
                    <tr key={item.id} className="hover:bg-white/[0.02] transition-colors group">
                      <td className="px-6 py-4 text-white font-semibold text-sm">
                        {itemDisplayName(item)}
                        <span className="block text-xs text-amber-300">{stockIssue(item, godownNames)}</span>
                        {item.barcode && <span className="block font-mono text-xs text-zinc-400">{item.barcode}</span>}
                        {item.batchExpiry && <span className={`block text-xs ${item.batchExpiry < today ? 'text-red-300' : 'text-zinc-400'}`}>
                          {item.batchExpiry < today ? 'Expired' : 'Expires'} {item.batchExpiry}
                        </span>}
                        <span className="block text-[9px] font-mono font-semibold tracking-[0.2em] text-zinc-500 uppercase mt-1">GST: <NumberFlow value={item.taxRate} />%</span>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center px-2.5 py-1 rounded border text-[9px] uppercase tracking-[0.2em] font-mono font-semibold ${item.type === 'product' ? 'bg-brand-primary/10 border-brand-primary/20 text-brand-primary' : 'bg-purple-500/10 border-purple-500/20 text-purple-500'}`}>
                          {item.type}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right text-zinc-300 font-semibold text-sm">
                        <div>₹<NumberFlow value={item.salePrice} format={{ maximumFractionDigits: 2 }} /></div>
                        {item.purchasePrice > 0 && (
                          <span className="inline-block text-[10px] font-mono text-emerald-400 font-medium mt-0.5">
                            +{Math.round(((item.salePrice - item.purchasePrice) / item.purchasePrice) * 100)}% margin
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-right text-zinc-300 font-semibold text-sm">
                        ₹<NumberFlow value={item.purchasePrice} format={{ maximumFractionDigits: 2 }} />
                      </td>
                      <td className="px-6 py-4 text-right">
                        {item.type === 'service' ? (
                          <span className="text-zinc-600">-</span>
                        ) : (
                          <div className="flex flex-col items-end">
                            <div className="flex items-center gap-2" title={item.currentStock <= item.lowStockAlertLimit ? "Low Stock" : ""}>
                              {item.currentStock <= item.lowStockAlertLimit && (
                                <AlertTriangle className="h-4 w-4 text-orange-500" />
                              )}
                              <span className={`font-semibold text-sm ${item.currentStock <= 0 ? 'text-red-500' : 'text-white'}`}>
                                <NumberFlow value={item.currentStock ?? item.openingStock ?? 0} format={{ maximumFractionDigits: 6 }} /> {item.unit}
                              </span>
                            </div>
                            {item.stockByGodown && item.stockByGodown.length > 0 && item.currentStock > 0 && (
                              <div className="text-[9px] font-mono font-semibold uppercase tracking-[0.2em] text-zinc-500 mt-1 space-y-0.5 text-right">
                                {item.stockByGodown.map(s => {
                                  const godownName = godownNames.get(s.godownId) || 'Unknown';
                                  return s.quantity > 0 ? <div key={s.godownId}>{godownName}: <NumberFlow value={s.quantity} format={{ maximumFractionDigits: 6 }} /></div> : null;
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        {canEditInventory ? (
                          <div className="flex items-center justify-end gap-1">
                            {item.type === 'product' && (
                              <>
                                <button onClick={() => openAdjModal(item, 'add')} className="text-zinc-500 hover:text-brand-primary p-2 transition-colors rounded-lg hover:bg-white/[0.04]" title="Restock">
                                  <Plus className="h-4 w-4" />
                                </button>
                                <button onClick={() => openAdjModal(item, 'reduce')} className="text-zinc-500 hover:text-brand-primary p-2 transition-colors rounded-lg hover:bg-white/[0.04]" title="Adjust Stock">
                                  <ArrowRightLeft className="h-4 w-4" />
                                </button>
                              </>
                            )}
                            <button onClick={() => router.push(`/inventory/${item.id}`)} className="text-zinc-500 hover:text-brand-primary p-2 transition-colors rounded-lg hover:bg-white/[0.04]" title="Edit Details">
                              <Edit className="h-4 w-4" />
                            </button>
                            <button onClick={() => handleDelete(item.id, item.name)} className="text-zinc-500 hover:text-red-500 p-2 transition-colors rounded-lg hover:bg-white/[0.04]" title="Delete Item">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="text-right text-[11px] font-mono text-zinc-600">Read-Only</div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {dataReady && !isLoading && <TablePagination range={range} onChange={setPage} />}
        </div>
      )}



      {/* Stock Adjustment Modal */}
      {isAdjModalOpen && adjustingItem && (
        <div role="dialog" aria-modal="true" aria-label="Stock adjustment" className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-[#0A0A0A] border border-white/[0.04] rounded-2xl shadow-xl w-full max-w-md max-h-[92dvh] overflow-hidden flex flex-col">
            <div className="px-6 py-5 border-b border-white/[0.04] flex justify-between items-center bg-[#0A0A0A]">
              <h2 className="text-lg font-heading font-semibold text-white">
                {adjMode === 'absolute' ? 'Set Stock Quantity' : adjType === 'add' ? 'Restock Item' : 'Adjust Stock'}
              </h2>
              <button aria-label="Close adjustment" disabled={isAdjusting} onClick={() => setIsAdjModalOpen(false)} className="text-zinc-500 hover:text-white transition-colors p-1.5 rounded-lg hover:bg-white/[0.02]">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="min-h-0 overflow-y-auto p-6">
              {/* Current Stock Information */}
              <div className="mb-4 flex gap-3 p-4 bg-white/[0.02] rounded-xl border border-white/[0.04] items-center">
                <div className="flex-1">
                  <p className="text-sm font-semibold text-white mb-1.5">{itemDisplayName(adjustingItem)}</p>
                  <p className="text-[9px] font-mono font-semibold tracking-[0.2em] text-zinc-500 uppercase flex items-center gap-1">
                    Current Stock ({adjGodownId ? (godowns.find(g => g.id === adjGodownId)?.name || 'Godown') : 'Global Pool'}): 
                    <span className="text-brand-primary">
                      <NumberFlow value={stockAt(adjustingItem, adjGodownId)} format={{ maximumFractionDigits: 6 }} /> {adjustingItem.unit}
                    </span>
                  </p>
                </div>
              </div>

              {/* Mode Switcher */}
              <div className="flex border-b border-white/[0.04] mb-5">
                <button
                  type="button"
                  onClick={() => setAdjMode('relative')}
                  className={`flex-1 pb-3 font-semibold text-xs border-b-2 transition-colors uppercase font-mono tracking-wider ${adjMode === 'relative' ? 'border-brand-primary text-brand-primary' : 'border-transparent text-zinc-500 hover:text-white'}`}
                >
                  Adjust (Delta)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdjMode('absolute');
                    setAbsoluteQty(stockAt(adjustingItem, adjGodownId));
                  }}
                  className={`flex-1 pb-3 font-semibold text-xs border-b-2 transition-colors uppercase font-mono tracking-wider ${adjMode === 'absolute' ? 'border-brand-primary text-brand-primary' : 'border-transparent text-zinc-500 hover:text-white'}`}
                >
                  Set Quantity (Absolute)
                </button>
              </div>

              <form id="adj-form" onSubmit={handleAdjustStock} className="space-y-5">
                {godowns.length > 0 && (
                  <div className="space-y-2">
                    <label className="text-[9px] font-mono font-semibold tracking-[0.2em] text-zinc-500 uppercase">Godown</label>
                    <select
                      value={adjGodownId}
                      onChange={e => {
                        const newGodownId = e.target.value;
                        setAdjGodownId(newGodownId);
                        setAbsoluteQty(stockAt(adjustingItem, newGodownId));
                      }}
                      className="w-full px-4 py-3 bg-[#0A0A0A] border border-white/[0.04] rounded-xl focus:outline-none focus:ring-1 focus:ring-brand-primary/50 text-white font-medium"
                    >
                      <option value="">-- Global Pool --</option>
                      {godowns.map(g => (
                        <option key={g.id} value={g.id}>{g.name}</option>
                      ))}
                    </select>
                  </div>
                )}

                {adjMode === 'relative' ? (
                  <>
                    <div className="space-y-2">
                      <label className="text-[9px] font-mono font-semibold tracking-[0.2em] text-zinc-500 uppercase">Type</label>
                      <div className="flex gap-2 p-1 bg-white/[0.02] border border-white/[0.04] rounded-xl">
                        <label className={`flex-1 flex items-center justify-center gap-2 py-2 cursor-pointer rounded-lg text-[11px] font-mono font-semibold transition-colors uppercase tracking-widest ${adjType === 'add' ? 'bg-brand-primary/10 text-brand-primary shadow-sm border border-brand-primary/20' : 'text-zinc-500 hover:text-white border border-transparent'}`}>
                          <input type="radio" checked={adjType === 'add'} onChange={() => setAdjType('add')} className="sr-only" />
                          <span>Add (+)</span>
                        </label>
                        <label className={`flex-1 flex items-center justify-center gap-2 py-2 cursor-pointer rounded-lg text-[11px] font-mono font-semibold transition-colors uppercase tracking-widest ${adjType === 'reduce' ? 'bg-red-500/10 text-red-500 shadow-sm border border-red-500/20' : 'text-zinc-500 hover:text-white border border-transparent'}`}>
                          <input type="radio" checked={adjType === 'reduce'} onChange={() => setAdjType('reduce')} className="sr-only" />
                          <span>Reduce (-)</span>
                        </label>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="text-[9px] font-mono font-semibold tracking-[0.2em] text-zinc-500 uppercase">Quantity to Adjust</label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        required
                        value={adjQty}
                        onChange={e => setAdjQty(Number(e.target.value))}
                        className="w-full px-4 py-3 bg-white/[0.02] border border-white/[0.04] rounded-xl focus:outline-none focus:ring-1 focus:ring-brand-primary/50 transition-all text-white font-medium"
                      />
                      {adjType === 'reduce' && adjQty > stockAt(adjustingItem, adjGodownId) && (
                        <p className="text-[9px] font-mono font-semibold tracking-[0.2em] uppercase text-orange-500 mt-2">The displayed stock may be insufficient. The latest stock is checked on save.</p>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="space-y-2">
                    <label className="text-[9px] font-mono font-semibold tracking-[0.2em] text-zinc-500 uppercase">New Total Quantity</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      required
                      aria-label="New stock count"
                      value={Number.isNaN(absoluteQty) ? '' : absoluteQty}
                      onChange={e => setAbsoluteQty(e.target.valueAsNumber)}
                      className="w-full px-4 py-3 bg-white/[0.02] border border-white/[0.04] rounded-xl focus:outline-none focus:ring-1 focus:ring-brand-primary/50 transition-all text-white font-medium"
                    />
                    {(() => {
                      const currentQty = stockAt(adjustingItem, adjGodownId);
                      if (!Number.isFinite(absoluteQty)) return null;
                      const delta = Number((absoluteQty - currentQty).toFixed(6));
                      return (
                        <p className={`text-[10px] font-mono font-semibold tracking-[0.1em] uppercase ${delta > 0 ? 'text-brand-primary' : delta < 0 ? 'text-orange-500' : 'text-zinc-500'}`}>
                          {delta > 0 ? `Effect: Adds +${delta} ${adjustingItem.unit}` : delta < 0 ? `Effect: Reduces -${Math.abs(delta)} ${adjustingItem.unit}` : 'Effect: No change'}
                        </p>
                      );
                    })()}
                  </div>
                )}

                <AlternateQuantity key={`${adjustingItem.id}:${adjMode}`} item={adjustingItem}
                  onUse={adjMode === 'relative' ? setAdjQty : setAbsoluteQty} />

                <div className="space-y-2">
                  <label className="text-[9px] font-mono font-semibold tracking-[0.2em] text-zinc-500 uppercase">Reason</label>
                  <select
                    value={adjReason}
                    onChange={e => setAdjReason(e.target.value)}
                    className="w-full px-4 py-3 bg-[#0A0A0A] border border-white/[0.04] rounded-xl focus:outline-none focus:ring-1 focus:ring-brand-primary/50 text-white font-medium"
                  >
                    <option value="Stock Check">Stock Check (Audit)</option>
                    <option value="Damage">Damage/Spoilage</option>
                    <option value="Lost">Lost or Stolen</option>
                    <option value="Internal Use">Internal Use</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="text-[9px] font-mono font-semibold tracking-[0.2em] text-zinc-500 uppercase">Notes (Optional)</label>
                  <input
                    type="text"
                    value={adjNotes}
                    onChange={e => setAdjNotes(e.target.value)}
                    className="w-full px-4 py-3 bg-white/[0.02] border border-white/[0.04] rounded-xl focus:outline-none focus:ring-1 focus:ring-brand-primary/50 text-white font-medium placeholder:text-zinc-600"
                    placeholder="E.g. Found extra box..."
                  />
                </div>
              </form>
            </div>

            {adjustmentError && <p role="alert" className="shrink-0 px-5 pb-3 text-sm text-amber-200">{adjustmentError}</p>}
            <div className="shrink-0 px-6 py-5 border-t border-white/[0.04] bg-[#0A0A0A] flex justify-end gap-3 rounded-b-2xl">
              <button
                type="button"
                disabled={isAdjusting}
                onClick={() => setIsAdjModalOpen(false)}
                className="px-6 py-2.5 text-sm font-semibold text-zinc-300 bg-white/[0.02] border border-white/[0.04] rounded-xl hover:bg-white/[0.04] transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="adj-form"
                disabled={isAdjusting || (adjMode === 'relative' && adjQty <= 0) || (adjMode === 'absolute' && absoluteQty < 0)}
                className="px-6 py-2.5 text-sm font-semibold text-black bg-brand-primary rounded-xl hover:bg-brand-primary/90 disabled:opacity-50 transition-colors shadow-sm"
              >
                {isAdjusting ? 'Saving...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
