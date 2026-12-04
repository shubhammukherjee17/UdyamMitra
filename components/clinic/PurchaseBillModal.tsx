'use client';

import { useState, useMemo, useRef } from 'react';
import { X, Plus, Trash2, Truck, CheckCircle2 } from 'lucide-react';
import { clinicInventoryCategory, clinicPurchaseAmounts } from '@/lib/clinic/operations';
import { clinicDate } from '@/lib/clinic/finance';
import { useClinicStore } from '@/store/useClinicStore';
import {
  ClinicPurchaseBillItem,
  ClinicPaymentMethod
} from '@/types/clinic';

interface PurchaseBillModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const categories = clinicInventoryCategory.options;
type PurchaseLine = Omit<ClinicPurchaseBillItem, 'taxAmount' | 'totalAmount'>;
const emptyLine: PurchaseLine = {
  id: '1', itemName: '', category: 'Tablets', batchNumber: '', expiryDate: '',
  quantity: 1, unit: 'Strip', unitPrice: 0, taxRate: 0,
};

export function PurchaseBillModal({ isOpen, onClose }: PurchaseBillModalProps) {
  const { suppliers, inventory, recordOperation } = useClinicStore();

  const [selectedSupplierId, setSelectedSupplierId] = useState<string>(suppliers[0]?.id || '');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(() => clinicDate(new Date()));
  const [paymentMethod, setPaymentMethod] = useState<ClinicPaymentMethod>('Bank Transfer');
  const [amountPaidInput, setAmountPaidInput] = useState<string>('');
  const [isFullPayment, setIsFullPayment] = useState(false);
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [error, setError] = useState('');
  const requestId = useRef<string | null>(null);
  const [items, setItems] = useState<PurchaseLine[]>([emptyLine]);
  const selectedSupplier = suppliers.find(supplier => supplier.id === selectedSupplierId);

  function updateLine(index: number, changes: Partial<PurchaseLine>) {
    setItems(lines => lines.map((line, position) => position === index ? { ...line, ...changes } : line));
  }

  function selectItem(index: number, itemId: string) {
    const item = inventory.find(record => record.id === itemId);
    updateLine(index, item ? {
      itemId, itemName: item.name, category: item.category, batchNumber: item.batchNumber,
      expiryDate: item.expiryDate, unit: item.unit, unitPrice: item.purchasePrice, taxRate: item.taxRate,
    } : { ...emptyLine, id: items[index].id, itemId: undefined });
  }

  const addItemRow = () => setItems(lines => [...lines, { ...emptyLine, id: crypto.randomUUID() }]);

  const removeItemRow = (index: number) => {
    if (items.length <= 1) return;
    setItems(lines => lines.filter((_, position) => position !== index));
  };

  const preview = useMemo(() => {
    try {
      return clinicPurchaseAmounts(items);
    } catch {
      return null;
    }
  }, [items]);
  const subtotal = preview?.subTotal ?? 0;
  const taxTotal = preview?.taxAmountTotal ?? 0;
  const grandTotal = preview?.grandTotal ?? 0;

  const amountPaid = useMemo(() => {
    if (isFullPayment) return grandTotal;
    return Math.min(grandTotal, Math.max(0, Number(amountPaidInput) || 0));
  }, [isFullPayment, grandTotal, amountPaidInput]);

  const balanceDue = useMemo(() => {
    return Math.max(0, Number((grandTotal - amountPaid).toFixed(2)));
  }, [grandTotal, amountPaid]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError('');
    if (!invoiceNumber.trim() || !selectedSupplier || !preview) {
      setError('Check the supplier, invoice number, and line quantities and prices.');
      return;
    }

    setIsSubmitting(true);
    try {
      requestId.current ??= crypto.randomUUID();
      const saved = await recordOperation({
        operation: 'purchase', requestId: requestId.current,
        data: {
          supplierId: selectedSupplier.id, invoiceNumber, invoiceDate, items,
          amountPaid: isFullPayment ? 'full' : Number(amountPaidInput) || 0,
          paymentMethod, notes: notes.trim() || undefined,
        },
      });
      if (!saved) return;
      requestId.current = null;
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the purchase.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div role="dialog" aria-modal="true" aria-label="Record Supplier Purchase Invoice" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-[#141613] border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/[0.08] bg-[#1a1c18]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#54D68C]/15 border border-[#54D68C]/30 flex items-center justify-center text-[#54D68C]">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-heading font-bold text-base text-white">Record Supplier Purchase Invoice</h2>
              <p className="text-xs text-[#9A9C97]">Auto-updates medical inventory stock levels and accounts payable</p>
            </div>
          </div>
          <button type="button" disabled={isSubmitting} onClick={onClose} className="p-2 text-[#9A9C97] hover:text-white rounded-full">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5 layout-scrollbar text-xs">
          {error && <p role="alert" className="text-red-400">{error}</p>}
          {/* Top Info */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-xl bg-white/[0.02] border border-white/[0.06]">
            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Select Supplier *</label>
              <select
                value={selectedSupplierId}
                onChange={(e) => setSelectedSupplierId(e.target.value)}
                className="w-full bg-[#1c1f1a] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
                required
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} (Bal: ₹{s.outstandingBalance})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Supplier Invoice No. *</label>
              <input
                type="text"
                placeholder="e.g. AMS-45821"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="w-full bg-[#1c1f1a] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
                required
              />
            </div>

            <div>
              <label className="text-[11px] text-[#9A9C97] block mb-1">Invoice Date</label>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="w-full bg-[#1c1f1a] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
              />
            </div>
          </div>

          {/* Items Table */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-white uppercase tracking-wider">
                Supplied Medicines & Consumables
              </h3>
              <button
                type="button"
                onClick={addItemRow}
                className="flex items-center gap-1 text-xs font-medium text-[#54D68C] hover:bg-[#54D68C]/10 px-2.5 py-1 rounded-lg border border-[#54D68C]/30"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Item</span>
              </button>
            </div>

            <div className="overflow-x-auto border border-white/[0.08] rounded-xl bg-[#111310]">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[#9A9C97] bg-white/[0.02]">
                    <th className="py-2.5 px-3 font-semibold">Medicine / Item Name</th>
                    <th className="py-2.5 px-2 font-semibold w-24">Category</th>
                    <th className="py-2.5 px-2 font-semibold w-24">Batch No</th>
                    <th className="py-2.5 px-2 font-semibold w-28">Expiry</th>
                    <th className="py-2.5 px-2 font-semibold w-16 text-center">Qty</th>
                    <th className="py-2.5 px-2 font-semibold w-20 text-right">Cost (₹)</th>
                    <th className="py-2.5 px-2 font-semibold w-20 text-center">GST %</th>
                    <th className="py-2.5 px-3 font-semibold w-28 text-right">Total (₹)</th>
                    <th className="py-2.5 px-2 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {items.map((item, idx) => (
                    <tr key={item.id} className="hover:bg-white/[0.02]">
                      <td className="p-2">
                        <select
                          aria-label={`Stock item ${idx + 1}`}
                          value={item.itemId ?? ''}
                          onChange={e => selectItem(idx, e.target.value)}
                          className="w-full bg-[#1c1f1a] border border-white/10 rounded px-1 py-1 text-white"
                        >
                          <option value="">New stock entry</option>
                          {inventory.map(record => (
                            <option key={record.id} value={record.id}>{record.name} · {record.batchNumber || record.sku}</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          placeholder="Medicine name"
                          readOnly={Boolean(item.itemId)}
                          value={item.itemName}
                          onChange={(e) => updateLine(idx, { itemName: e.target.value })}
                          className="w-full bg-transparent border-b border-transparent focus:border-[#54D68C] px-1 py-1 text-white focus:outline-none"
                          required
                        />
                        <input
                          aria-label={`Unit ${idx + 1}`}
                          value={item.unit}
                          readOnly={Boolean(item.itemId)}
                          onChange={e => updateLine(idx, { unit: e.target.value })}
                          className="w-full bg-transparent px-1 py-1 text-white"
                          required
                        />
                      </td>
                      <td className="p-2">
                        <select
                          value={item.category}
                          onChange={(e) => updateLine(idx, { category: clinicInventoryCategory.parse(e.target.value) })}
                          className="w-full bg-[#1c1f1a] border border-white/10 rounded px-1.5 py-1 text-[11px] text-white focus:outline-none"
                        >
                          {categories.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          value={item.batchNumber}
                          onChange={(e) => updateLine(idx, { batchNumber: e.target.value })}
                          className="w-full bg-[#1c1f1a] border border-white/10 rounded px-1.5 py-1 text-white font-mono focus:outline-none"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="date"
                          value={item.expiryDate}
                          onChange={(e) => updateLine(idx, { expiryDate: e.target.value })}
                          className="w-full bg-[#1c1f1a] border border-white/10 rounded px-1.5 py-1 text-white focus:outline-none"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0.000001"
                          step="0.000001"
                          value={item.quantity}
                          onChange={(e) => updateLine(idx, { quantity: Number(e.target.value) })}
                          className="w-full bg-[#1c1f1a] border border-white/10 rounded px-1.5 py-1 text-center text-white focus:outline-none font-mono"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={item.unitPrice}
                          onChange={(e) => updateLine(idx, { unitPrice: Number(e.target.value) })}
                          className="w-full bg-[#1c1f1a] border border-white/10 rounded px-1.5 py-1 text-right text-white focus:outline-none font-mono"
                        />
                      </td>
                      <td className="p-2">
                        <select
                          value={item.taxRate}
                          onChange={(e) => updateLine(idx, { taxRate: Number(e.target.value) })}
                          className="w-full bg-[#1c1f1a] border border-white/10 rounded px-1 py-1 text-center text-white focus:outline-none text-[11px]"
                        >
                          <option value="0">0%</option>
                          <option value="5">5%</option>
                          <option value="12">12%</option>
                          <option value="18">18%</option>
                        </select>
                      </td>
                      <td className="p-2 text-right font-mono font-semibold text-white">
                        ₹{(((preview?.lines[idx]?.net ?? 0) + (preview?.lines[idx]?.tax ?? 0)) / 100).toFixed(2)}
                      </td>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeItemRow(idx)}
                          className="text-[#9A9C97] hover:text-red-400 p-1"
                          disabled={items.length <= 1}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bottom Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            <div className="space-y-3">
              <div>
                <label className="text-[11px] text-[#9A9C97] block mb-1">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as ClinicPaymentMethod)}
                  className="w-full bg-[#1c1f1a] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
                >
                  <option value="Bank Transfer">Bank Transfer (NEFT/RTGS)</option>
                  <option value="UPI">UPI / QR</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Cash">Cash</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] text-[#9A9C97] block mb-1">Notes / GRN Ref</label>
                <input
                  type="text"
                  placeholder="Goods received note, transport LR number..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full bg-[#1c1f1a] border border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-[#54D68C]"
                />
              </div>
            </div>

            {/* Calculations */}
            <div className="p-4 rounded-xl bg-[#171916] border border-white/10 space-y-2">
              <div className="flex justify-between text-xs text-[#9A9C97]">
                <span>Goods Subtotal</span>
                <span className="font-mono text-white">₹{subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-xs text-[#9A9C97]">
                <span>Inward GST (Input Tax Credit)</span>
                <span className="font-mono text-white">₹{taxTotal.toFixed(2)}</span>
              </div>
              <div className="pt-2 border-t border-white/10 flex justify-between font-bold text-white text-sm">
                <span>Grand Total</span>
                <span className="font-mono text-base text-[#54D68C]">₹{grandTotal.toFixed(2)}</span>
              </div>

              <div className="pt-2 border-t border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-[#9A9C97]">Amount Paid to Supplier</label>
                  <label className="flex items-center gap-1 text-[11px] text-[#54D68C] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isFullPayment}
                      onChange={(e) => setIsFullPayment(e.target.checked)}
                      className="rounded accent-[#54D68C]"
                    />
                    <span>Full Paid (₹{grandTotal})</span>
                  </label>
                </div>

                {!isFullPayment && (
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    max={grandTotal}
                    placeholder="Amount paid now (₹)"
                    value={amountPaidInput}
                    onChange={(e) => setAmountPaidInput(e.target.value)}
                    className="w-full bg-black/50 border border-white/10 rounded-lg px-3 py-1.5 font-mono text-white focus:outline-none focus:border-[#54D68C]"
                  />
                )}

                <div className="flex justify-between text-xs pt-1">
                  <span className="text-[#FFB871] font-semibold">Payable Balance Due to Vendor:</span>
                  <span className="font-mono font-bold text-[#FFB871]">₹{balanceDue.toFixed(2)}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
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
              className="px-5 py-2 rounded-full bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs shadow-md transition-all flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSubmitting ? 'Saving...' : 'Save Purchase & Restock'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
