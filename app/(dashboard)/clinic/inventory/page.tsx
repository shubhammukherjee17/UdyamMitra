'use client';

import { useState, useMemo } from 'react';
import { Plus, Search, RefreshCw } from 'lucide-react';
import { clinicDate, clinicExpiry } from '@/lib/clinic/finance';
import { useClinicStore } from '@/store/useClinicStore';
import { usePermission } from '@/hooks/useAuth';
import { ClinicNav } from '@/components/clinic/ClinicNav';
import { AddInventoryItemModal } from '@/components/clinic/AddInventoryItemModal';
import { StockAdjustmentModal } from '@/components/clinic/StockAdjustmentModal';
import { PurchaseBillModal } from '@/components/clinic/PurchaseBillModal';
import { ClinicInventoryItem } from '@/types/clinic';

export default function ClinicInventoryPage() {
  const canEdit = usePermission('clinic', 'edit');
  const { inventory, stockAdjustments } = useClinicStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'low_stock' | 'expiring_soon'>('all');
  const [isAddItemOpen, setIsAddItemOpen] = useState(false);
  const [isPurchaseOpen, setIsPurchaseOpen] = useState(false);
  const [selectedAdjustItem, setSelectedAdjustItem] = useState<ClinicInventoryItem | null>(null);

  const today = clinicDate(new Date());

  // Total valuation & counts
  const inventoryStats = useMemo(() => {
    let totalStockValue = 0;
    let lowStockCount = 0;
    let expiringCount = 0;

    inventory.forEach((item) => {
      totalStockValue += item.currentStock * item.purchasePrice;
      if (item.currentStock <= item.reorderLevel) lowStockCount++;
      const expiry = clinicExpiry(item.expiryDate, today);
      if (expiry === 'Expired' || expiry === 'Near Expiry') expiringCount++;
    });

    return { totalStockValue, lowStockCount, expiringCount };
  }, [inventory, today]);

  // Filtered Items
  const filteredItems = useMemo(() => {

    return inventory.filter((item) => {
      const matchSearch =
        !searchQuery.trim() ||
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.sku ?? '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.batchNumber ?? '').toLowerCase().includes(searchQuery.toLowerCase());

      if (filterType === 'low_stock') {
        return matchSearch && item.currentStock <= item.reorderLevel;
      }
      if (filterType === 'expiring_soon') {
        const expiry = clinicExpiry(item.expiryDate, today);
        return matchSearch && (expiry === 'Expired' || expiry === 'Near Expiry');
      }

      return matchSearch;
    });
  }, [inventory, searchQuery, filterType, today]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <ClinicNav />

      {/* Stats Summary Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-md">
          <div className="text-[11px] font-medium text-[#9A9C97] mb-1">Total Inventory Valuation</div>
          <div className="font-mono text-xl font-bold text-white">
            ₹{inventoryStats.totalStockValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <div className="text-[10px] text-[#9A9C97] mt-1">{inventory.length} total SKU lines</div>
        </div>

        <button
          onClick={() => setFilterType('all')}
          className={`p-4 rounded-2xl border text-left transition-all ${
            filterType === 'all'
              ? 'bg-[#171916] border-[#54D68C]/50 shadow-md ring-1 ring-[#54D68C]/20'
              : 'bg-[#171916] border-white/[0.08] hover:border-white/20'
          }`}
        >
          <div className="text-[11px] font-medium text-[#54D68C] mb-1">All Stock Items</div>
          <div className="font-mono text-xl font-bold text-[#54D68C]">{inventory.length}</div>
          <div className="text-[10px] text-[#9A9C97] mt-1">Pharmacy & consumables</div>
        </button>

        <button
          onClick={() => setFilterType('low_stock')}
          className={`p-4 rounded-2xl border text-left transition-all ${
            filterType === 'low_stock'
              ? 'bg-[#171916] border-[#FF8A34]/50 shadow-md ring-1 ring-[#FF8A34]/20'
              : 'bg-[#171916] border-white/[0.08] hover:border-white/20'
          }`}
        >
          <div className="text-[11px] font-medium text-[#FFB871] mb-1">Low Stock Alerts</div>
          <div className="font-mono text-xl font-bold text-[#FFB871]">{inventoryStats.lowStockCount}</div>
          <div className="text-[10px] text-[#9A9C97] mt-1">Below reorder limit</div>
        </button>

        <button
          onClick={() => setFilterType('expiring_soon')}
          className={`p-4 rounded-2xl border text-left transition-all ${
            filterType === 'expiring_soon'
              ? 'bg-[#171916] border-red-500/50 shadow-md ring-1 ring-red-500/20'
              : 'bg-[#171916] border-white/[0.08] hover:border-white/20'
          }`}
        >
          <div className="text-[11px] font-medium text-red-400 mb-1">Expired or Due Within 60 Days</div>
          <div className="font-mono text-xl font-bold text-red-400">{inventoryStats.expiringCount}</div>
          <div className="text-[10px] text-red-400 mt-1">Review these batches</div>
        </button>
      </div>

      {/* Main Stock Table */}
      <div className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-[#9A9C97] absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search medicine name, SKU, or batch number..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#111310] border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-[#75777F] focus:outline-none focus:border-[#54D68C]"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              disabled={!canEdit}
              onClick={() => setIsPurchaseOpen(true)}
              className="flex items-center gap-1.5 bg-white/10 hover:bg-white/15 text-white text-xs font-semibold px-3.5 py-2 rounded-full transition-all"
            >
              <span>+ Record Supplier Bill</span>
            </button>
            <button
              disabled={!canEdit}
              onClick={() => setIsAddItemOpen(true)}
              className="flex items-center gap-1.5 bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs px-4 py-2 rounded-full transition-all shadow-md"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Add Stock Item</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.08] text-[#9A9C97] bg-white/[0.02]">
                <th className="py-3 px-3 font-semibold">Medicine / Item</th>
                <th className="py-3 px-3 font-semibold">SKU & Category</th>
                <th className="py-3 px-3 font-semibold">Batch No</th>
                <th className="py-3 px-3 font-semibold">Expiry</th>
                <th className="py-3 px-3 font-semibold text-right">Cost (₹)</th>
                <th className="py-3 px-3 font-semibold text-right">Selling MRP (₹)</th>
                <th className="py-3 px-3 font-semibold text-center">In Stock</th>
                <th className="py-3 px-3 font-semibold text-center">Status</th>
                <th className="py-3 px-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-8 text-xs text-[#9A9C97]">
                    No inventory records match the filter
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const isLow = item.currentStock <= item.reorderLevel;
                  const expiry = clinicExpiry(item.expiryDate, today);
                  const needsExpiryReview = expiry === 'Expired' || expiry === 'Near Expiry';

                  return (
                    <tr key={item.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-3 px-3">
                        <div className="font-medium text-white">{item.name}</div>
                        <span className="text-[10px] text-[#9A9C97]">{item.supplierName || 'Clinic Inventory'}</span>
                      </td>
                      <td className="py-3 px-3 text-[#9A9C97]">
                        <span className="font-mono text-white text-[11px] block">{item.sku}</span>
                        <span className="text-[10px]">{item.category}</span>
                      </td>
                      <td className="py-3 px-3 font-mono text-[#54D68C]">{item.batchNumber}</td>
                      <td className="py-3 px-3 font-mono">
                        <span className={needsExpiryReview ? 'text-red-400 font-bold' : 'text-[#9A9C97]'}>
                          {item.expiryDate || '—'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-[#9A9C97]">
                        ₹{item.purchasePrice.toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-white">
                        ₹{item.sellingPrice.toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className="font-mono font-bold text-white text-sm">
                          {item.currentStock}
                        </span>
                        <span className="text-[10px] text-[#9A9C97] ml-1">{item.unit}</span>
                      </td>
                      <td className="py-3 px-3 text-center">
                        {needsExpiryReview && (
                          <span className="px-2 py-0.5 rounded bg-red-500/15 text-red-300 border border-red-500/30 text-[10px] font-bold">
                            {expiry}
                          </span>
                        )}
                        {isLow && (
                          <span className="px-2 py-0.5 rounded bg-[#FF8A34]/15 text-[#FFB871] border border-[#FF8A34]/30 text-[10px] font-bold">
                            Low Stock
                          </span>
                        )}
                        {!needsExpiryReview && !isLow && (
                          <span className="px-2 py-0.5 rounded bg-[#54D68C]/15 text-[#54D68C] border border-[#54D68C]/30 text-[10px] font-bold">
                            In Stock
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          disabled={!canEdit}
                          onClick={() => setSelectedAdjustItem(item)}
                          className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-white text-[11px] font-medium transition-colors inline-flex items-center gap-1"
                        >
                          <RefreshCw className="w-3 h-3 text-[#54D68C]" />
                          <span>Adjust</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Stock Adjustment Audit Log Section */}
      {stockAdjustments.length > 0 && (
        <div className="p-5 rounded-2xl bg-[#171916] border border-white/[0.08] shadow-lg">
          <h3 className="font-heading font-bold text-sm text-white mb-2">Recent Stock Adjustment Logs</h3>
          <div className="space-y-1.5">
            {stockAdjustments.slice(0, 4).map((adj) => (
              <div key={adj.id} className="flex justify-between p-2.5 rounded-xl bg-black/30 text-xs text-[#9A9C97]">
                <div>
                  <strong className="text-white">{adj.itemName}</strong>: {adj.type === 'add' ? 'Added' : 'Deducted'} {adj.quantity} units ({adj.reason})
                </div>
                <span className="font-mono">{new Date(adj.date).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modals */}
      <AddInventoryItemModal isOpen={isAddItemOpen} onClose={() => setIsAddItemOpen(false)} />
      {selectedAdjustItem && <StockAdjustmentModal
        item={selectedAdjustItem}
        isOpen
        onClose={() => setSelectedAdjustItem(null)}
      />}
      {isPurchaseOpen && <PurchaseBillModal isOpen onClose={() => setIsPurchaseOpen(false)} />}
    </div>
  );
}
