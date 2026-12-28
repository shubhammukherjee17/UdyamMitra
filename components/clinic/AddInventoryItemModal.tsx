'use client';

import { useState } from 'react';
import { X, Package, CheckCircle2 } from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';
import { ClinicInventoryCategory } from '@/types/clinic';

interface AddInventoryItemModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const categories: ClinicInventoryCategory[] = [
  'Tablets',
  'Capsules',
  'Syrups',
  'Injections',
  'Ointments',
  'Consumables',
  'Equipment',
  'Diagnostics',
  'Other'
];

export function AddInventoryItemModal({ isOpen, onClose }: AddInventoryItemModalProps) {
  const { addInventoryItem, suppliers } = useClinicStore();

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState<ClinicInventoryCategory>('Tablets');
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('2028-06-30');
  const [purchasePrice, setPurchasePrice] = useState<number | string>(50);
  const [sellingPrice, setSellingPrice] = useState<number | string>(85);
  const [currentStock, setCurrentStock] = useState<number | string>(20);
  const [reorderLevel, setReorderLevel] = useState<number | string>(15);
  const [unit, setUnit] = useState('Strip');
  const [taxRate, setTaxRate] = useState<number>(12);
  const [supplierName, setSupplierName] = useState(suppliers[0]?.name || '');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      alert('Item name is required');
      return;
    }

    setIsSubmitting(true);
    try {
      const generatedSku = sku.trim() || `MED-${name.substring(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
      const generatedBatch = batchNumber.trim() || `BAT-${Math.floor(1000 + Math.random() * 9000)}`;

      await addInventoryItem({
        name: name.trim(),
        sku: generatedSku,
        category,
        batchNumber: generatedBatch,
        expiryDate,
        purchasePrice: Number(purchasePrice) || 0,
        sellingPrice: Number(sellingPrice) || 0,
        currentStock: Number(currentStock) || 0,
        reorderLevel: Number(reorderLevel) || 10,
        unit,
        taxRate: Number(taxRate) || 0,
        supplierName: supplierName || undefined
      });
      onClose();
    } catch (err) {
      if (process.env.NODE_ENV !== 'production') console.error(err);
      alert('Failed to add inventory item');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-lg bg-[#171916] border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08] bg-[#1c1f1a]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#54D68C]/15 text-[#54D68C] flex items-center justify-center">
              <Package className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-heading font-bold text-sm text-white">Add Medicine / Stock Item</h3>
              <p className="text-[11px] text-[#9A9C97]">Batch tracking, low-stock threshold & MRP</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-[#9A9C97] hover:text-white rounded-full">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Item / Medicine Name *</label>
              <input
                type="text"
                placeholder="e.g. Cetirizine 10mg"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
                required
              />
            </div>
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ClinicInventoryCategory)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-2.5 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Batch Number</label>
              <input
                type="text"
                placeholder="e.g. CZ-901"
                value={batchNumber}
                onChange={(e) => setBatchNumber(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-[#54D68C]"
              />
            </div>
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Expiry Date</label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-2.5 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Unit</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-2.5 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              >
                <option value="Strip">Strip</option>
                <option value="Bottle">Bottle</option>
                <option value="Vial">Vial</option>
                <option value="Pcs">Pcs</option>
                <option value="Box">Box</option>
                <option value="Roll">Roll</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Purchase Cost (₹)</label>
              <input
                type="number"
                min="0"
                placeholder="0"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 font-mono text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Selling Price / MRP (₹) *</label>
              <input
                type="number"
                min="0"
                placeholder="0"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 font-mono text-white font-bold focus:outline-none focus:border-[#54D68C]"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Opening Stock</label>
              <input
                type="number"
                min="0"
                placeholder="0"
                value={currentStock}
                onChange={(e) => setCurrentStock(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 font-mono text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Reorder Alert Limit</label>
              <input
                type="number"
                min="1"
                placeholder="10"
                value={reorderLevel}
                onChange={(e) => setReorderLevel(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 font-mono text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">GST Tax Rate</label>
              <select
                value={taxRate}
                onChange={(e) => setTaxRate(Number(e.target.value))}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-2.5 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              >
                <option value="0">0%</option>
                <option value="5">5%</option>
                <option value="12">12%</option>
                <option value="18">18%</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-[11px] text-[#9A9C97] block mb-1">Primary Supplier</label>
            <select
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
            >
              <option value="">-- Select Supplier --</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs text-[#9A9C97] hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-full bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs shadow-md transition-all flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSubmitting ? 'Adding...' : 'Add Medicine Item'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
