'use client';

import { useRef, useState } from 'react';
import { X, PackagePlus, PackageMinus, RefreshCw } from 'lucide-react';
import { useClinicStore } from '@/store/useClinicStore';
import { ClinicInventoryItem } from '@/types/clinic';

interface StockAdjustmentModalProps {
  item: ClinicInventoryItem | null;
  isOpen: boolean;
  onClose: () => void;
}

export function StockAdjustmentModal({ item, isOpen, onClose }: StockAdjustmentModalProps) {
  const { recordOperation } = useClinicStore();

  const [type, setType] = useState<'add' | 'reduce'>('reduce');
  const [quantity, setQuantity] = useState<number | string>(1);
  const [reason, setReason] = useState<'Damaged' | 'Expired' | 'Audit Correction' | 'Purchase' | 'Return' | 'Other'>('Expired');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef<string | null>(null);

  if (!isOpen || !item) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError('');
    const numQty = Number(quantity) || 0;
    if (numQty <= 0) {
      setError('Please enter a valid adjustment quantity');
      return;
    }
    if (type === 'reduce' && numQty > item.currentStock) {
      setError(`Cannot reduce more than current stock (${item.currentStock})`);
      return;
    }

    setIsSubmitting(true);
    try {
      requestId.current ??= crypto.randomUUID();
      const saved = await recordOperation({
        operation: 'adjustment', requestId: requestId.current,
        data: { itemId: item.id, type, quantity: numQty, reason, notes: notes.trim() || undefined },
      });
      if (!saved) return;
      requestId.current = null;
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not adjust stock.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Adjust Stock Level" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#171916] border border-white/10 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08] bg-[#1c1f1a]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#54D68C]/15 text-[#54D68C] flex items-center justify-center">
              <RefreshCw className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-heading font-bold text-sm text-white">Adjust Stock Level</h3>
              <p className="text-[11px] text-[#9A9C97]">{item.name} (Batch: {item.batchNumber})</p>
            </div>
          </div>
          <button type="button" disabled={isSubmitting} onClick={onClose} className="p-1.5 text-[#9A9C97] hover:text-white rounded-full">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {error && <p role="alert" className="text-red-400">{error}</p>}
          <div className="p-3 rounded-xl bg-black/30 border border-white/5 flex justify-between items-center">
            <div>
              <span className="text-[#9A9C97] block">Current Available Stock</span>
              <strong className="text-white text-base font-mono">{item.currentStock} {item.unit}</strong>
            </div>
            <div>
              <span className="text-[#9A9C97] block text-right">Expiry Date</span>
              <span className="text-white font-mono">{item.expiryDate}</span>
            </div>
          </div>

          <div>
            <label className="text-[11px] text-[#9A9C97] block mb-1">Adjustment Action</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setType('reduce')}
                className={`py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 border transition-all ${
                  type === 'reduce'
                    ? 'bg-red-500/20 text-red-300 border-red-500/40 font-bold'
                    : 'bg-[#111310] border-white/10 text-[#9A9C97]'
                }`}
              >
                <PackageMinus className="w-4 h-4" />
                <span>Deduct / Write-off</span>
              </button>
              <button
                type="button"
                onClick={() => setType('add')}
                className={`py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 border transition-all ${
                  type === 'add'
                    ? 'bg-[#54D68C]/20 text-[#54D68C] border-[#54D68C]/40 font-bold'
                    : 'bg-[#111310] border-white/10 text-[#9A9C97]'
                }`}
              >
                <PackagePlus className="w-4 h-4" />
                <span>Add / Stock-in</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Quantity ({item.unit}) *</label>
              <input
                type="number"
                min="0.000001"
                step="0.000001"
                placeholder="1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-3 py-2 font-mono text-white font-bold focus:outline-none focus:border-[#54D68C]"
                required
              />
            </div>

            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Reason *</label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value as typeof reason)}
                className="w-full bg-[#111310] border border-white/10 rounded-lg px-2.5 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              >
                <option value="Expired">Expired</option>
                <option value="Damaged">Damaged / Broken</option>
                <option value="Audit Correction">Physical Audit Correction</option>
                <option value="Purchase">Purchase Delivery</option>
                <option value="Return">Patient Return</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-[11px] text-[#9A9C97] block mb-1">Notes / Justification</label>
            <textarea
              rows={2}
              placeholder="e.g. Broken vial during storage inspection"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-[#111310] border border-white/10 rounded-lg p-2 text-white focus:outline-none focus:border-[#54D68C]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/10">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-4 py-2 text-xs text-[#9A9C97] hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-full bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs shadow-md transition-all"
            >
              {isSubmitting ? 'Adjusting...' : 'Update Stock'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
