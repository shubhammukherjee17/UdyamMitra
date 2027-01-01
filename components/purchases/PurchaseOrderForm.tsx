'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm, useFieldArray, useWatch } from 'react-hook-form';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { itemDisplayName } from '@/lib/inventory/catalog';
import { useTransactionStore } from '@/store/useTransactionStore';
import { Transaction, TransactionItem } from '@/types';
import { ArrowLeft, Plus, Trash2, Send } from 'lucide-react';
import { invoiceLine, invoiceTotals } from '@/lib/sales/invoice';
import { addCalendarDays, scheduleDay } from '@/lib/recurring/schedule';
import { useNotificationStore } from '@/store/useNotificationStore';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';

type POFormData = {
  partyId: string;
  vendorName?: string;
  vendorPhone?: string;
  vendorAddress?: string;
  number: string;
  date: string;
  dueDate: string;
  items: TransactionItem[];
};

type Plan = { vendorId?: string; items: TransactionItem[]; dueDate: string; cancel: () => void };

function calculate(items: TransactionItem[]) {
  try {
    const lines = items.map(invoiceLine);
    return { lines, ...invoiceTotals(lines) };
  } catch { return null; }
}

export default function PurchaseOrderForm({ plan }: { plan?: Plan }) {
  const addNotification = useNotificationStore((state) => state.addNotification);
  const router = useRouter();
  const { parties, items: inventoryItems } = useMasterDataStore();
  const { addTransaction } = useTransactionStore();
  const [created] = useState(() => Date.now());
  const today = scheduleDay(created, 'Asia/Kolkata');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // We show vendors for purchase orders
  const vendors = parties.filter(p => p.type === 'vendor');

  const { register, control, handleSubmit, setValue } = useForm<POFormData>({
    defaultValues: {
      partyId: plan?.vendorId ?? '',
      vendorName: '',
      vendorPhone: '',
      vendorAddress: '',
      number: `PO-${created.toString(36).toUpperCase()}`,
      date: today,
      dueDate: plan?.dueDate ?? addCalendarDays(today, 14),
      items: plan?.items ?? [{ itemId: '', name: '', quantity: 1, rate: 0, discount: 0, taxRate: 18, taxAmount: 0, totalAmount: 0, netAmount: 0 }],
    }
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'items'
  });

  const watchItems = useWatch({ control, name: 'items' });
  const watchPartyId = useWatch({ control, name: 'partyId' });

  const amounts = calculate(watchItems);
  const { subTotal = 0, discountTotal = 0, taxAmountTotal = 0, grandTotal = 0 } = amounts ?? {};

  const handleItemSelect = (index: number, itemId: string) => {
    const selectedItem = inventoryItems.find(i => i.id === itemId);
    if (selectedItem) {
      setValue(`items.${index}.name`, itemDisplayName(selectedItem));
      setValue(`items.${index}.rate`, selectedItem.purchasePrice);
      setValue(`items.${index}.taxRate`, selectedItem.taxRate);
    }
  };

  const onSubmit = async (data: POFormData) => {
    if (data.items.length === 0 || !data.items[0].itemId) {
      addNotification("Please add at least one item", 'warning');
      return;
    }

    if (data.dueDate && data.dueDate < data.date) {
      addNotification('Expected delivery cannot precede the order date.', 'warning');
      return;
    }
    const totals = calculate(data.items);
    if (!totals || data.items.some(line => !line.itemId || line.quantity > 1000000 || (plan && !line.rate))) {
      addNotification('Check each product, quantity, price, discount and tax before saving.', 'warning');
      return;
    }
    setIsSubmitting(true);
    try {
      const selectedParty = parties.find(p => p.id === data.partyId);

      if (plan?.vendorId && (data.partyId !== plan.vendorId || selectedParty?.type !== 'vendor')) {
        addNotification('Supplier unavailable. Compare prices again.', 'warning');
        setIsSubmitting(false);
        return;
      }
      const isWalkIn = data.partyId === 'walk-in';
      const finalPartyName = isWalkIn ? (data.vendorName || 'Walk-in Vendor') : (selectedParty?.name || 'Unknown Vendor');

      const transactionData: Omit<Transaction, 'id'> = {
        type: 'purchase_order',
        number: data.number,
        date: new Date(data.date).toISOString(),
        dueDate: data.dueDate ? new Date(data.dueDate).toISOString() : undefined,
        partyId: data.partyId,
        partyName: finalPartyName,
        customerPhone: isWalkIn ? data.vendorPhone : undefined,
        customerAddress: isWalkIn ? data.vendorAddress : undefined,
        items: data.items.map((item, index) => {
          const line = totals.lines[index];
          return { ...item, taxAmount: line.tax / 100, totalAmount: (line.net + line.tax) / 100, netAmount: line.net / 100 };
        }),
        subTotal: totals.subTotal,
        taxAmountTotal: totals.taxAmountTotal,
        discountTotal: totals.discountTotal,
        grandTotal: totals.grandTotal,
        amountPaid: 0, // POs don't involve immediate payment
        status: 'sent' // Creating standardizes it as sent to vendor
      };

      await addTransaction(transactionData);
      addNotification("Purchase Order created successfully.", 'success');
      router.push('/purchases/orders');
    } catch (error) {
      if (process.env.NODE_ENV !== 'production') console.error("Error saving PO:", error);
      addNotification("Failed to save Purchase Order.", 'error');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl min-w-0 mx-auto space-y-6 pb-24">
      <div className="flex items-center gap-4">
        <button
          onClick={plan?.cancel ?? (() => router.back())}
          className="p-2 border border-white/5 bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white rounded-xl transition-colors"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Create Purchase Order</h1>
          {plan && <p className="text-sm text-zinc-400">Review supplier, prices, delivery and open orders. Saving records a sent order without contacting the supplier.</p>}
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <div className="bg-[#141414] p-6 sm:p-8 rounded-2xl shadow-sm border border-zinc-800 relative">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 relative z-10">
            <div className="min-w-0 space-y-2 col-span-1 md:col-span-2">
              <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Vendor *</label>
              {plan?.vendorId ? <>
                <input type="hidden" {...register('partyId')} />
                <p className="break-words py-2 font-semibold">{vendors.find(v => v.id === plan.vendorId)?.name}</p>
                <p className="text-sm text-amber-200">Estimated rates include previous discounts. Confirm current prices with this supplier.</p>
              </> : <select
                {...register("partyId", { required: true })}
                className="w-full px-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium"
              >
                <option value="">Select Vendor</option>
                <option value="walk-in">Walk-in / Custom Vendor</option>
                {vendors.map(c => (
                  <option key={c.id} value={c.id}>{c.name} {c.gstin ? `(${c.gstin})` : ''}</option>
                ))}
              </select>}
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">PO No *</label>
              <input
                {...register("number", { required: true })}
                className="w-full px-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-zinc-600"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Issue Date *</label>
              <input
                type="date"
                {...register("date", { required: true })}
                className="w-full px-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium pl-3 [color-scheme:dark]"
              />
            </div>
          </div>

          {/* Walk-in Custom Details */}
          {watchPartyId === 'walk-in' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 relative z-10 mt-6 pt-6 border-t border-zinc-800/80 animate-in fade-in slide-in-from-top-4 duration-300">
              <div className="space-y-2">
                <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Vendor Name</label>
                <input
                  {...register("vendorName", { required: true })}
                  className="w-full px-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-zinc-600"
                  placeholder="e.g. ABC Suppliers"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Phone Number</label>
                <input
                  {...register("vendorPhone")}
                  className="w-full px-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-zinc-600"
                  placeholder="+91 9876543210"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Billing Address</label>
                <textarea
                  {...register("vendorAddress")}
                  rows={1}
                  className="w-full px-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-zinc-600 resize-none"
                  placeholder="Street, City, PIN"
                />
              </div>
            </div>
          )}
        </div>

        {/* Line Items */}
        <div className="bg-[#141414] rounded-2xl shadow-sm border border-zinc-800 overflow-hidden">
          <div className="p-5 border-b border-zinc-800/80 bg-zinc-900/40">
            <h2 className="font-semibold text-white text-base">Order Items</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-zinc-900/60 text-zinc-400 font-semibold tracking-wider uppercase text-xs border-b border-zinc-800/80">
                <tr>
                  <th className="px-5 py-4 w-[30%]">Item</th>
                  <th className="px-5 py-4 w-24">Qty</th>
                  <th className="px-5 py-4 w-32">Purch. Rate (₹)</th>
                  <th className="px-5 py-4 w-28">Disc (₹)</th>
                  <th className="px-5 py-4 w-28">GST (%)</th>
                  <th className="px-5 py-4 w-32">Tax (₹)</th>
                  <th className="px-5 py-4 text-right">Amount (₹)</th>
                  <th className="px-5 py-4 w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {fields.map((field, index) => (
                  <tr key={field.id} className="hover:bg-white/5 transition-colors group">
                    <td className="px-5 py-3">
                      {plan ? <><span className="block max-w-52 whitespace-normal break-words">{field.name} ({field.unit})</span>
                        <input type="hidden" {...register(`items.${index}.itemId`)} /></> : <select
                        {...register(`items.${index}.itemId`, { required: true })}
                        onChange={(e) => {
                          register(`items.${index}.itemId`).onChange(e); // Trigger RHF
                          handleItemSelect(index, e.target.value);
                        }}
                        className="w-full px-3 py-2 bg-zinc-900/60 border border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium min-w-[150px]"
                      >
                        <option value="">Select Item</option>
                        {inventoryItems.map(item => (
                          <option key={item.id} value={item.id}>{itemDisplayName(item)}</option>
                        ))}
                      </select>}
                      <input type="hidden" {...register(`items.${index}.name`)} />
                    </td>
                    <td className="px-5 py-3">
                      <input
                        type="number" step="0.000001" min="0.000001" max="1000000" required
                        {...register(`items.${index}.quantity`, { valueAsNumber: true })}
                        className="w-full px-3 py-2 bg-zinc-900/60 border border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium min-w-[80px]"
                      />
                    </td>
                    <td className="px-5 py-3">
                      <input
                        type="number" step="0.01" min={plan ? "0.01" : "0"} required
                        {...register(`items.${index}.rate`, { valueAsNumber: true })}
                        className="w-full px-3 py-2 bg-zinc-900/60 border border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium min-w-[100px]"
                      />
                    </td>
                    <td className="px-5 py-3">
                      <input
                        type="number" step="0.01"
                        {...register(`items.${index}.discount`, { valueAsNumber: true })}
                        className="w-full px-3 py-2 bg-zinc-900/60 border border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium min-w-[80px]"
                      />
                    </td>
                    <td className="px-5 py-3">
                      <select
                        {...register(`items.${index}.taxRate`, { valueAsNumber: true })}
                        className="w-full px-3 py-2 bg-zinc-900/60 border border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium min-w-[80px]"
                      >
                        {![0, 5, 12, 18, 28].includes(field.taxRate) && <option value={field.taxRate}>{field.taxRate}%</option>}
                        <option value={0}>0%</option>
                        <option value={5}>5%</option>
                        <option value={12}>12%</option>
                        <option value={18}>18%</option>
                        <option value={28}>28%</option>
                      </select>
                    </td>
                    <td className="px-5 py-3">
                      <div className="w-full px-3 py-2.5 bg-[#0a0a0a] border border-white/5 rounded-xl text-slate-400 font-medium min-w-[100px]">
                        {amounts ? amounts.lines[index]?.tax / 100 : '—'}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="font-bold text-white pr-2 min-w-[100px]">
                        {amounts && amounts.lines[index] ? (amounts.lines[index].net + amounts.lines[index].tax) / 100 : '—'}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => remove(index)}
                        className="text-slate-500 hover:text-red-500 hover:bg-red-500/10 p-2 rounded-lg transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div hidden={!!plan} className="p-5 border-t border-zinc-800/80 bg-zinc-900/40">
            <button
              type="button"
              onClick={() => append({ itemId: '', name: '', quantity: 1, rate: 0, discount: 0, taxRate: 18, taxAmount: 0, totalAmount: 0, netAmount: 0 })}
              className="flex items-center gap-2 text-sm font-semibold text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 px-4 py-2 rounded-lg transition-colors border border-emerald-500/20"
            >
              <Plus className="h-4 w-4" /> Add Line Item
            </button>
          </div>
        </div>

        {/* Footer Totals */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="hidden md:block"></div>
          <div className="bg-[#141414] p-6 rounded-2xl shadow-sm border border-zinc-800 relative">
            <div className="space-y-4 text-sm relative z-10">
              <div className="flex justify-between text-zinc-400 font-medium">
                <span>Total Value</span>
                <span className="text-white"><AnimatedNumber value={subTotal} format="currency" /></span>
              </div>
              <div className="flex justify-between text-zinc-400 font-medium">
                <span>Total Discount</span>
                <span className="text-red-400">- <AnimatedNumber value={discountTotal} format="currency" /></span>
              </div>
              <div className="flex justify-between text-zinc-400 font-medium">
                <span>Tax Estimated (GST)</span>
                <span className="text-amber-400">+ <AnimatedNumber value={taxAmountTotal} format="currency" /></span>
              </div>
              <div className="pt-4 border-t border-zinc-800/80 flex justify-between font-bold text-xl text-white">
                <span>Order Total</span>
                <span><AnimatedNumber value={grandTotal} format="currency" /></span>
              </div>
            </div>
          </div>
        </div>

        {/* Action Bar */}
        <div className={plan ? "pb-12" : "fixed bottom-0 left-0 right-0 lg:left-64 bg-[#0a0a0a]/90 backdrop-blur-md border-t border-zinc-800/80 p-4 flex justify-end shadow-lg z-40"}>
          <div className="flex flex-wrap gap-2 max-w-5xl mx-auto w-full justify-end sm:px-4 md:px-6">
            <button
              type="button"
              onClick={plan?.cancel ?? (() => router.back())}
              className="px-6 py-2.5 text-sm font-semibold text-zinc-300 bg-zinc-900 border border-zinc-800 rounded-xl hover:bg-zinc-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !fields.length}
              className="px-6 py-2.5 flex items-center gap-2 text-sm font-semibold text-zinc-950 bg-emerald-500 rounded-xl hover:bg-emerald-400 disabled:opacity-50 transition-all active:scale-[0.98] shadow-sm"
            >
              <Send className="h-4 w-4" />
              {isSubmitting ? 'Saving...' : plan ? 'Save PO' : 'Send PO'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
