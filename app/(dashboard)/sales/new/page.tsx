'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm, useFieldArray, useWatch } from 'react-hook-form';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useTransactionStore } from '@/store/useTransactionStore';
import type { TransactionItem } from '@/types';
import { invoiceLine, invoicePayment, invoiceTotals, type SaleRequest } from '@/lib/sales/invoice';
import { ArrowLeft, Plus, Trash2, Save } from 'lucide-react';
import { format } from 'date-fns';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { useNotificationStore } from '@/store/useNotificationStore';
import { itemDisplayName, lookupBarcode } from '@/lib/inventory/catalog';
import { AlternateQuantity } from '@/components/inventory/AlternateQuantity';

type InvoiceFormData = {
  partyId: string;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  number: string;
  date: string;
  dueDate: string;
  items: TransactionItem[];
  amountPaid: number;
};

export default function NewSalePage() {
  const searchParams = useSearchParams();
  const editId = searchParams.get('editId');
  const isQuotation = !editId && searchParams.get('mode') === 'quotation';
  return <SaleForm key={editId ?? (isQuotation ? 'quotation' : 'invoice')} editId={editId} isQuotation={isQuotation} />;
}

function SaleForm({ editId, isQuotation }: { editId: string | null; isQuotation: boolean }) {
  const addNotification = useNotificationStore((state) => state.addNotification);
  const router = useRouter();
  const { parties, items: inventoryItems } = useMasterDataStore();
  const { transactions, saveSaleInvoice, saveQuotation, isLoading } = useTransactionStore();
  const documentLabel = isQuotation ? 'Quotation' : 'Invoice';
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [barcode, setBarcode] = useState('');
  const [barcodeError, setBarcodeError] = useState('');
  const submitting = useRef(false);
  const requestId = useRef<string | null>(null);
  useEffect(() => {
    if (editId) void useTransactionStore.getState().loadInvoice(editId);
  }, [editId]);
  const invoiceToEdit = transactions.find(t => t.id === editId && t.type === 'sale_invoice');

  const customers = parties.filter(p => p.type === 'customer');

  const { register, control, handleSubmit, setValue } = useForm<InvoiceFormData>({
    defaultValues: {
      partyId: '',
      customerName: '',
      customerPhone: '',
      customerAddress: '',
      number: `${isQuotation ? 'QUO' : 'INV'}-${crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`,
      date: format(new Date(), 'yyyy-MM-dd'),
      dueDate: '',
      items: [{ itemId: '', name: '', quantity: 1, rate: 0, discount: 0, taxRate: 18, taxAmount: 0, totalAmount: 0, netAmount: 0 }],
      amountPaid: 0
    }
  });

  const { fields, append, remove, replace } = useFieldArray({
    control,
    name: 'items'
  });

  // Pre-fill if editing
  useEffect(() => {
    if (invoiceToEdit) {
      const existingTx = invoiceToEdit;
      if (existingTx) {
        setValue('partyId', existingTx.partyId);
        setValue('number', existingTx.number);
        setValue('date', format(new Date(existingTx.date), 'yyyy-MM-dd'));
        setValue('dueDate', existingTx.dueDate ? format(new Date(existingTx.dueDate), 'yyyy-MM-dd') : '');
        setValue('amountPaid', existingTx.amountPaid);
        if (existingTx.partyId === 'walk-in') {
           setValue('customerName', existingTx.partyName);
           setValue('customerPhone', existingTx.customerPhone);
           setValue('customerAddress', existingTx.customerAddress);
        }
        replace(existingTx.items);
      }
    }
  }, [invoiceToEdit, setValue, replace]);

  const [watchItems, watchAmountPaid, watchPartyId] = useWatch({ control, name: ['items', 'amountPaid', 'partyId'] });
  const preview = watchItems.map((line) => {
    try {
      return invoiceLine(line);
    } catch {
      return null;
    }
  });
  const { subTotal, discountTotal, taxAmountTotal, grandTotal } = (() => {
    try {
      return invoiceTotals(preview.filter((line): line is NonNullable<typeof line> => line !== null));
    } catch {
      return invoiceTotals([]);
    }
  })();

  const handleItemSelect = (index: number, itemId: string) => {
    const selectedItem = inventoryItems.find(i => i.id === itemId);
    if (selectedItem) {
      setValue(`items.${index}.name`, itemDisplayName(selectedItem));
      setValue(`items.${index}.rate`, selectedItem.salePrice);
      setValue(`items.${index}.taxRate`, selectedItem.taxRate);
    }
  };

  const addByBarcode = () => {
    const item = lookupBarcode(inventoryItems, barcode);
    if (!item) { setBarcodeError('No item matches this barcode.'); return; }
    const empty = watchItems.findIndex(line => !line.itemId);
    if (empty >= 0) {
      setValue(`items.${empty}.itemId`, item.id, { shouldValidate: true });
      handleItemSelect(empty, item.id);
    } else {
      append({ itemId: item.id, name: itemDisplayName(item), quantity: 1, rate: item.salePrice,
        discount: 0, taxRate: item.taxRate, taxAmount: 0, totalAmount: 0, netAmount: 0 }, { shouldFocus: false });
    }
    setBarcode('');
    setBarcodeError('');
  };

  const onSubmit = async (data: InvoiceFormData) => {
    if (submitting.current) return;
    if (editId && !invoiceToEdit) {
      setSaveError('Sales invoice not found.');
      return;
    }
    if (!data.items.length || data.items.some(({ itemId }) => !itemId)) {
      setSaveError(`Choose an inventory item or service for every ${documentLabel.toLowerCase()} line.`);
      return;
    }

    submitting.current = true;
    setIsSubmitting(true);
    setSaveError('');
    try {
      const totals = invoiceTotals(data.items.map(invoiceLine));
      const input: Pick<SaleRequest, 'number' | 'date' | 'partyId' | 'customerName' | 'customerPhone' | 'customerAddress' | 'items'> = {
        number: data.number, date: data.date,
        partyId: data.partyId, customerName: data.customerName,
        customerPhone: data.customerPhone, customerAddress: data.customerAddress,
        items: data.items.map(({ itemId, quantity, rate, discount, taxRate }) => ({ itemId, quantity, rate, discount, taxRate })),
      };
      requestId.current ??= crypto.randomUUID();
      if (isQuotation) {
        const saved = await saveQuotation({ ...input, action: 'create', requestId: requestId.current });
        if (!saved) return;
        requestId.current = null;
        addNotification('Quotation created successfully.', 'success');
        router.push(`/sales/quotations/${saved.quotation.id}`);
        return;
      }
      invoicePayment(data.amountPaid, totals.totalCents);
      if (!await saveSaleInvoice({
        ...input, requestId: requestId.current, invoiceId: invoiceToEdit?.id,
        revision: invoiceToEdit ? invoiceToEdit.saleRevision ?? 0 : undefined,
        dueDate: data.dueDate || undefined, amountPaid: data.amountPaid,
      })) return;
      requestId.current = null;
      addNotification(editId ? 'Invoice updated successfully.' : 'Invoice created successfully.', 'success');
      router.push('/sales');
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : `Could not save the ${documentLabel.toLowerCase()}.`);
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  };

  if (editId && (isLoading || !invoiceToEdit)) {
    return <p className="p-8 text-zinc-400">{isLoading ? 'Loading invoice…' : 'Sales invoice not found.'}</p>;
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-32 sm:pb-24">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="p-2 text-slate-400 hover:text-white hover:bg-white/5 rounded-full transition"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white flex items-center gap-3">
              <span className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center border border-emerald-500/20">
                <span className="w-3 h-3 bg-emerald-400 rounded-sm"></span>
              </span>
              {isQuotation ? 'New Sales Quotation' : editId ? 'Edit Sale Invoice' : 'New Sale Invoice'}
            </h1>
          </div>
        </div>

        {/* Quick Header Save on Mobile */}
        <button
          type="submit"
          form="sales-form"
          disabled={isSubmitting}
          className="sm:hidden px-4 py-2 flex items-center gap-1.5 text-xs font-bold text-zinc-950 bg-emerald-500 rounded-xl hover:bg-emerald-400 disabled:opacity-50 transition-all shadow-sm active:scale-95"
        >
          <Save className="h-3.5 w-3.5" />
          {isSubmitting ? '...' : (editId ? 'Update' : 'Save')}
        </button>
      </div>

      {saveError && (
        <p role="alert" className="rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-300">
          {saveError}
        </p>
      )}
      <form id="sales-form" onSubmit={handleSubmit(onSubmit, () => setSaveError(`Complete the required ${documentLabel.toLowerCase()} fields.`))} className="space-y-6">
        {/* Header Details */}
        <div className="bg-[#141414] p-6 rounded-2xl shadow-sm border border-zinc-800 relative">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 relative z-10">
            <div className="space-y-2">
              <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Customer *</label>
              <select
                {...register("partyId", { required: true })}
                className="w-full px-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium"
              >
                <option value="">Select Customer</option>
                <option value="walk-in">Walk-in / Custom Customer</option>
                {customers.map(c => (
                  <option key={c.id} value={c.id}>{c.name} {c.gstin ? `(${c.gstin})` : ''}</option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <label htmlFor="sale-number" className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">{documentLabel} No *</label>
              <input
                id="sale-number"
                {...register("number", { required: true })}
                className="w-full px-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-zinc-600"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="sale-date" className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">{documentLabel} Date *</label>
              <input
                id="sale-date"
                type="date"
                {...register("date", { required: true })}
                className="w-full px-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium [color-scheme:dark]"
              />
            </div>
          </div>

          {!isQuotation && <div className="mt-4 max-w-xs space-y-2">
            <label htmlFor="invoice-due-date" className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Due Date</label>
            <input
              id="invoice-due-date"
              type="date"
              {...register('dueDate')}
              className="w-full px-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl text-white [color-scheme:dark]"
            />
          </div>}

          {/* Walk-in Customer Custom Details */}
          {watchPartyId === 'walk-in' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 relative z-10 mt-6 pt-6 border-t border-zinc-800/80 animate-in fade-in slide-in-from-top-4 duration-300">
              <div className="space-y-2">
                <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Customer Name</label>
                <input
                  {...register("customerName", { required: true })}
                  className="w-full px-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-zinc-600"
                  placeholder="e.g. John Doe"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Phone Number</label>
                <input
                  {...register("customerPhone")}
                  className="w-full px-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-zinc-600"
                  placeholder="+91 9876543210"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Billing Address</label>
                <textarea
                  {...register("customerAddress")}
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
          <div className="p-5 border-b border-zinc-800/80">
            <h2 className="font-semibold text-white">Items</h2>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="grid gap-1 text-xs text-zinc-300">Scan or enter barcode
                <input value={barcode} onChange={event => { setBarcode(event.target.value); setBarcodeError(''); }}
                  onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addByBarcode(); } }}
                  className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white" />
              </label>
              <button type="button" onClick={addByBarcode} className="rounded-lg border border-white/15 px-3 py-2 text-sm text-white">Add by barcode</button>
            </div>
            {barcodeError && <p role="alert" className="mt-2 text-sm text-red-300">{barcodeError}</p>}
          </div>
          <div className="overflow-x-auto px-5 pb-5 pt-2">
            <table className="w-full text-left font-medium">
              <thead className="text-xs uppercase tracking-wider text-zinc-400 font-semibold">
                <tr>
                  <th className="py-4 min-w-[180px]">Item</th>
                  <th className="px-3 py-4 w-[110px]">Qty</th>
                  <th className="px-3 py-4 w-[130px]">Rate (₹)</th>
                  <th className="px-3 py-4 w-[110px]">Disc (₹)</th>
                  <th className="px-3 py-4 w-[110px]">GST (%)</th>
                  <th className="px-3 py-4 w-[120px]">Tax (₹)</th>
                  <th className="px-4 py-4 w-[140px] text-right">Amount (₹)</th>
                  <th className="px-2 py-4 w-12 text-center"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {fields.map((field, index) => {
                  const item = inventoryItems.find(item => item.id === watchItems[index]?.itemId);
                  return (
                  <tr key={field.id} className="group">
                    <td className="py-3 pr-4">
                      <select
                        {...register(`items.${index}.itemId`, { required: true })}
                        onChange={(e) => {
                          register(`items.${index}.itemId`).onChange(e); // Trigger RHF
                          handleItemSelect(index, e.target.value);
                        }}
                        className="w-full min-w-[80px] px-3 py-2 text-sm font-medium bg-zinc-900/60 border border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white transition-colors"
                      >
                        <option value="">Select Item</option>
                        {inventoryItems.map(item => (
                          <option key={item.id} value={item.id}>{itemDisplayName(item)}</option>
                        ))}
                      </select>
                      <input type="hidden" {...register(`items.${index}.name`)} />
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number" step="0.000001" min="0.000001"
                        {...register(`items.${index}.quantity`, { valueAsNumber: true })}
                        className="w-full min-w-[80px] px-3 py-2 text-sm font-medium bg-zinc-900/60 border border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white transition-colors"
                      />
                      {item && <AlternateQuantity key={item.id} item={item}
                        onUse={quantity => setValue(`items.${index}.quantity`, quantity, { shouldValidate: true })} />}
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number" step="0.01"
                        {...register(`items.${index}.rate`, { valueAsNumber: true })}
                        className="w-full min-w-[80px] px-3 py-2 text-sm font-medium bg-zinc-900/60 border border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white transition-colors"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number" step="0.01"
                        {...register(`items.${index}.discount`, { valueAsNumber: true })}
                        className="w-full min-w-[80px] px-3 py-2 text-sm font-medium bg-zinc-900/60 border border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white transition-colors"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <select
                        {...register(`items.${index}.taxRate`, { valueAsNumber: true })}
                        className="w-full min-w-[80px] px-3 py-2 text-sm font-medium bg-zinc-900/60 border border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white transition-colors"
                      >
                        <option value={0}>0%</option>
                        <option value={5}>5%</option>
                        <option value={12}>12%</option>
                        <option value={18}>18%</option>
                        <option value={28}>28%</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <div className="w-full px-3 py-2 bg-white/5 line-clamp-1 rounded-lg text-zinc-400 border border-transparent font-medium flex items-center h-[38px] text-sm">
                        {preview[index] ? (preview[index].tax / 100).toFixed(2) : "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="font-semibold text-white text-base">
                        {preview[index] ? ((preview[index].net + preview[index].tax) / 100).toFixed(2) : "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => remove(index)}
                        className="text-zinc-500 hover:text-red-400 p-2 transition-colors rounded-lg hover:bg-red-500/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="p-5 border-t border-zinc-800/80 bg-zinc-900/40">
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
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-20">
          {!isQuotation && <div className="bg-[#141414] p-6 rounded-2xl shadow-sm border border-zinc-800 space-y-4 h-fit relative">
            <h3 className="font-semibold text-white border-b border-zinc-800/80 pb-3 uppercase tracking-wider text-xs">Payment Collection</h3>
            <div className="space-y-3 pt-2">
              <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Amount Received (₹)</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500 font-bold">₹</span>
                <input
                  type="number" step="0.01"
                  {...register("amountPaid", { valueAsNumber: true })}
                  className="w-full px-4 py-3.5 pl-8 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-2xl font-bold text-white"
                />
              </div>
            </div>
            {watchAmountPaid > 0 && (
              <p className="text-xs font-medium text-zinc-400 flex justify-between bg-zinc-900/80 p-3 rounded-lg border border-zinc-800">
                <span>Remaining Balance</span>
                <span className="text-white font-semibold"><AnimatedNumber value={Math.max(0, grandTotal - (watchAmountPaid || 0))} format="currency" /></span>
              </p>
            )}
          </div>}

          <div className="bg-[#141414] p-6 rounded-2xl shadow-sm border border-zinc-800 relative overflow-hidden">
            <div className="space-y-4 text-sm font-medium relative z-10">
              <div className="flex justify-between text-zinc-400">
                <span>Subtotal</span>
                <span className="text-white"><AnimatedNumber value={subTotal} format="currency" /></span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Total Discount</span>
                <span className="text-red-400 flex items-center gap-1">- <AnimatedNumber value={discountTotal} format="currency" /></span>
              </div>
              <div className="flex justify-between text-zinc-400">
                <span>Total Tax (GST)</span>
                <span className="text-amber-400 flex items-center gap-1">+ <AnimatedNumber value={taxAmountTotal} format="currency" /></span>
              </div>
              <div className="pt-4 mt-2 border-t border-zinc-800/80 flex justify-between items-center">
                <span className="font-semibold text-zinc-300 uppercase tracking-wider text-xs">Grand Total</span>
                <span className="font-bold text-3xl text-white"><AnimatedNumber value={grandTotal} format="currency" /></span>
              </div>
            </div>
          </div>
        </div>

        {/* Action Bar */}
        <div className="fixed bottom-0 left-0 right-0 lg:left-64 bg-[#0a0a0a]/95 backdrop-blur-xl border-t border-zinc-800/80 p-3 sm:p-4 z-50 shadow-2xl">
          <div className="flex items-center justify-between gap-3 max-w-7xl mx-auto px-2 sm:px-6">
            {/* Mobile Grand Total preview */}
            <div className="flex flex-col sm:hidden">
              <span className="text-[10px] uppercase font-mono tracking-wider text-zinc-400">Grand Total</span>
              <span className="text-base font-bold text-white leading-tight">
                ₹{grandTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </span>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-4 ml-auto w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={() => router.back()}
                className="px-4 sm:px-6 py-2.5 text-xs sm:text-sm font-semibold text-zinc-300 bg-zinc-900 border border-zinc-800 rounded-xl hover:bg-zinc-800 transition-colors active:scale-95"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex-1 sm:flex-none px-6 sm:px-8 py-2.5 flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-zinc-950 bg-emerald-500 rounded-xl hover:bg-emerald-400 disabled:opacity-50 transition-all active:scale-[0.98] shadow-[0_0_20px_rgba(84,214,140,0.25)]"
              >
                <Save className="h-4 w-4" />
                {isSubmitting ? 'Saving...' : editId ? 'Update Invoice' : `Save ${documentLabel}`}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
