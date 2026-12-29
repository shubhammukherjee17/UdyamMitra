'use client';

import { workspaceRevision } from '@/lib/workspace/revision';
import { useAuth } from '@/hooks/useAuth';
import { acceptedScans, scanWorkspaceFile } from '@/lib/ai/client';
import { receiptPreview } from '@/lib/ai/receipt';
import { useState, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useForm, useFieldArray, useWatch } from 'react-hook-form';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useTransactionStore } from '@/store/useTransactionStore';
import type { TransactionItem } from '@/types';
import { invoiceLine, invoicePayment, invoiceTotals } from '@/lib/sales/invoice';
import type { PurchaseRequest } from '@/lib/purchases/bill';
import { isEditablePurchaseBill } from '@/lib/parties/ledger';
import { ArrowLeft, Plus, Trash2, Save, Sparkles, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { useNotificationStore } from '@/store/useNotificationStore';
import { orderProgress, partialOrderDiscount, remainingOrderLines } from '@/lib/purchases/orderProgress';
import { approvalsFetch, requestedApproval } from '@/lib/approvals/client';
import { itemDisplayName } from '@/lib/inventory/catalog';
import { AlternateQuantity } from '@/components/inventory/AlternateQuantity';

type InvoiceFormData = {
  partyId: string;
  vendorName?: string;
  vendorPhone?: string;
  vendorAddress?: string;
  number: string;
  date: string;
  items: TransactionItem[];
  amountPaid: number;
};


export default function NewPurchasePage() {
  const { businessId } = useAuth();
  const searchParams = useSearchParams();
  const fromPoId = searchParams.get('fromPo');
  const editId = searchParams.get('editId');
  return <PurchaseBillForm key={JSON.stringify([businessId, fromPoId, editId])} fromPoId={fromPoId} editId={editId} />;
}

function PurchaseBillForm({ fromPoId, editId }: { fromPoId: string | null; editId: string | null }) {
  const { user, businessId } = useAuth();
  const addNotification = useNotificationStore((state) => state.addNotification);
  const router = useRouter();
  const { parties, items: inventoryItems } = useMasterDataStore();
  const { transactions, savePurchaseBill, isLoading } = useTransactionStore();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveError, setSaveError] = useState('');
  const submitting = useRef(false);
  const requestId = useRef<string | null>(null);
  const editSnapshot = useRef<number | null>(null);
  const orderRevision = useRef<number | null>(null);
  useEffect(() => {
    const id = editId || fromPoId;
    if (id) void useTransactionStore.getState().loadPurchase(id, !editId);
  }, [editId, fromPoId]);
  const billToEdit = transactions.find((row) => row.id === editId && row.type === 'purchase_invoice');
  const orderId = billToEdit?.linkedPurchaseBillId ?? fromPoId;
  const order = transactions.find((row) => row.id === orderId && row.type === 'purchase_order');
  const receiving = Boolean(fromPoId && !editId);
  const canReceive = receiving && order ? orderProgress(order, transactions).canReceive : false;
  const [isScanning, setIsScanning] = useState(false);

  // We show vendors for purchases
  const vendors = parties.filter(p => p.type === 'vendor');

  const { register, control, handleSubmit, setValue } = useForm<InvoiceFormData>({
    defaultValues: {
      partyId: '',
      vendorName: '',
      vendorPhone: '',
      vendorAddress: '',
      number: `BILL-${crypto.randomUUID().replaceAll('-', '').slice(0, 11).toUpperCase()}`,
      date: format(new Date(), 'yyyy-MM-dd'),
      items: [{ itemId: '', name: '', quantity: 1, rate: 0, discount: 0, taxRate: 18, taxAmount: 0, totalAmount: 0, netAmount: 0 }],
      amountPaid: 0
    }
  });

  const { fields, append, remove, replace } = useFieldArray({
    control,
    name: 'items'
  });

  // Pre-fill if coming from a PO or Editing
  useEffect(() => {
    if (receiving && canReceive && order && orderRevision.current === null) {
      orderRevision.current = order.purchaseRevision ?? 0;
      setValue('partyId', order.partyId);
      if (order.partyId === 'walk-in') {
        setValue('vendorName', order.partyName);
        setValue('vendorPhone', order.customerPhone ?? '');
        setValue('vendorAddress', order.customerAddress ?? '');
      }
      replace(remainingOrderLines(order));
    } else if (editId) {
      const sourceTx = billToEdit;
      if (sourceTx && editSnapshot.current === null) {
        editSnapshot.current = sourceTx.purchaseRevision ?? 0;
        setValue('partyId', sourceTx.partyId);
        setValue('number', sourceTx.number);
        setValue('date', sourceTx.date.slice(0, 10));
        setValue('amountPaid', sourceTx.amountPaid || 0);
        
        if (sourceTx.partyId === 'walk-in') {
          setValue('vendorName', sourceTx.partyName);
          setValue('vendorPhone', sourceTx.customerPhone || '');
          setValue('vendorAddress', sourceTx.customerAddress || '');
        }
        
        if (sourceTx.items && sourceTx.items.length > 0) {
          replace(sourceTx.items);
        }
      }
    }
  }, [receiving, canReceive, editId, order, billToEdit, setValue, replace]);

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
      setValue(`items.${index}.rate`, selectedItem.purchasePrice);
      setValue(`items.${index}.taxRate`, selectedItem.taxRate);
    }
  };

  const updateReceiptDiscount = (fieldIndex: number, quantity: number) => {
    const line = fields[fieldIndex];
    const original = line.orderLineIndex === undefined ? undefined : order?.items[line.orderLineIndex];
    if (!original || !Number.isFinite(quantity) || quantity < 0 || quantity > line.quantity) return;
    const ordered = Math.round(original.quantity * 1_000_000);
    const remaining = Math.round(line.quantity * 1_000_000);
    const discount = partialOrderDiscount(original.discount, ordered, ordered - remaining, Math.round(quantity * 1_000_000));
    setValue(`items.${fieldIndex}.discount`, discount);
  };

  const handleReceiptScan = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || isScanning || submitting.current) return;
    const isCurrent = workspaceRevision.capture();
    setIsScanning(true);
    try {
      const receipt = await scanWorkspaceFile(file, 'document', user, businessId);
      const preview = receiptPreview(receipt);
      if (!isCurrent()) return;
      if (receipt.vendorName) {
        setValue('partyId', 'walk-in');
        setValue('vendorName', receipt.vendorName);
      }
      if (receipt.date) setValue('date', receipt.date);
      if (receipt.number) setValue('number', receipt.number);
      replace(preview.items);
      addNotification('Receipt details added to the form. Check the amounts and any missing GST before posting.', 'success');
    } catch (error) {
      if (isCurrent()) addNotification(error instanceof Error ? error.message : 'Could not scan this receipt.', 'error');
    } finally {
      if (isCurrent()) setIsScanning(false);
    }
  };

  const onSubmit = async (data: InvoiceFormData, event?: React.BaseSyntheticEvent) => {
    if (submitting.current || isScanning) return;
    const lines = data.items.map((line, index) => ({ ...line, orderLineIndex: fields[index]?.orderLineIndex }))
      .filter(line => !receiving || (line.quantity !== 0 && !Number.isNaN(line.quantity)));
    if (!lines.length) {
      setSaveError(receiving ? 'Enter the quantity received for at least one line.' : 'Add at least one bill line.');
      return;
    }
    if (lines.some(({ itemId, name }) => (!itemId || itemId === 'walk-in') && !name?.trim())) {
      setSaveError('Choose an inventory item or enter a custom name on every line.');
      return;
    }
    const isCurrent = workspaceRevision.capture();
    submitting.current = true;
    setIsSubmitting(true);
    setSaveError('');
    try {
      const totals = invoiceTotals(lines.map(invoiceLine));
      invoicePayment(data.amountPaid, totals.totalCents);
      requestId.current ??= crypto.randomUUID();
      const input: Omit<PurchaseRequest, 'businessId'> = {
        billId: billToEdit?.id, revision: billToEdit ? editSnapshot.current ?? undefined : undefined,
        orderId: receiving ? order?.id : undefined, orderRevision: receiving ? orderRevision.current ?? undefined : undefined,
        requestId: requestId.current, partyId: data.partyId,
        number: data.number, date: data.date, vendorName: data.vendorName, vendorPhone: data.vendorPhone,
        vendorAddress: data.vendorAddress, amountPaid: data.amountPaid,
        items: lines.map(({ itemId, name, quantity, rate, discount, taxRate, orderLineIndex }) => ({
          itemId, name, quantity, rate, discount, taxRate, orderLineIndex,
        })),
      };
      if (requestedApproval(event)) {
        if (!businessId) throw new Error('Choose a workspace before requesting approval.');
        await approvalsFetch({ action: 'submit', kind: 'purchases', input: { ...input, businessId } });
        if (!isCurrent()) return;
        requestId.current = null;
        addNotification('Purchase bill sent for approval.', 'success');
        router.push('/approvals');
        return;
      }
      const saved = await savePurchaseBill(input);
      if (!saved || !isCurrent()) return;
      requestId.current = null;
      addNotification(saved.alreadyBilled ? 'Opened the bill already posted for this order.' : 'Purchase bill posted successfully.', 'success');
      router.push(orderId ? `/purchases/${encodeURIComponent(saved.billId)}` : '/purchases');
    } catch (error) {
      if (isCurrent()) setSaveError(error instanceof Error ? error.message : 'Could not save the purchase bill.');
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  };

  if (editId ? !billToEdit : fromPoId && !order) {
    return <p className="p-8 text-zinc-400">{isLoading ? 'Loading purchase…' : 'Purchase document not found.'}</p>;
  }
  if (billToEdit && !isEditablePurchaseBill(billToEdit)) {
    return <p className="p-8 text-zinc-400">This bill is closed for editing.</p>;
  }
  if (receiving && order && !canReceive) {
    return <p className="p-8 text-zinc-400">This order has no available receipt quantities. <Link className="text-brand-primary" href={`/purchases/orders/${encodeURIComponent(order.id)}`}>View order and bills</Link></p>;
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-24">
      <div className="flex flex-wrap items-center gap-4">
        <button
          onClick={() => router.back()}
          className="p-2 text-slate-400 hover:text-white hover:bg-white/5 rounded-full transition"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-3">
            <span className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center border border-emerald-500/20">
              <span className="w-3 h-3 bg-emerald-400 rounded-sm"></span>
            </span>
            {editId ? 'Edit Purchase Bill' : receiving ? 'Receive Purchase Order' : 'Record Purchase Bill'}
          </h1>
        </div>
        
        <div className="ml-auto flex items-center gap-2">
          {!orderId && <label className={`cursor-pointer flex items-center justify-center gap-2 bg-zinc-900 border border-zinc-800 text-zinc-300 hover:bg-zinc-800 hover:text-white px-3 sm:px-4 py-2 rounded-xl transition-all text-xs font-semibold shadow-sm ${isScanning ? 'opacity-50 pointer-events-none' : ''}`}>
            {isScanning ? <Loader2 className="w-4 h-4 animate-spin text-emerald-400" /> : <Sparkles className="w-4 h-4 text-emerald-400" />}
            <span className="hidden sm:inline">{isScanning ? 'Scanning...' : 'Auto-Fill Receipt'}</span>
            <span className="sm:hidden">{isScanning ? '...' : 'Scan'}</span>
            <input type="file" accept={acceptedScans} onChange={handleReceiptScan} disabled={isScanning || isSubmitting} className="hidden" />
          </label>}

          <button
            type="submit"
            form="purchase-form"
            disabled={isSubmitting || isScanning}
            className="sm:hidden px-4 py-2 flex items-center gap-1.5 text-xs font-bold text-zinc-950 bg-emerald-500 rounded-xl hover:bg-emerald-400 disabled:opacity-50 transition-all shadow-sm active:scale-95"
          >
            <Save className="h-3.5 w-3.5" />
            {isSubmitting ? '...' : (editId ? 'Update' : 'Save')}
          </button>
        </div>
      </div>

      {!orderId && <p className="text-sm text-zinc-400">Choosing a receipt starts scanning and may send the file or its text to NVIDIA. Remove private details first.</p>}
      {order && <p className="text-sm text-zinc-400">Purchase order {order.number}.{!editId && ' This bill includes the order’s full quantities.'}</p>}
      {saveError && <p role="alert" className="rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-300">{saveError}</p>}
      <form id="purchase-form" onSubmit={handleSubmit(onSubmit, () => setSaveError('Complete the required purchase fields.'))} className="space-y-6">
        <div className="bg-[#141414] p-6 rounded-2xl shadow-sm border border-zinc-800 relative">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 relative z-10">
            <div className="space-y-2">
              <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Vendor *</label>
              {orderId ? <>
                <input type="hidden" {...register('partyId', { required: true })} />
                <p className="py-3 text-sm text-white">{billToEdit?.partyName ?? order?.partyName}</p>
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
              <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Bill No *</label>
              <input
                {...register("number", { required: true })}
                className="w-full px-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium placeholder:text-zinc-600"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Bill Date *</label>
              <input
                type="date"
                {...register("date", { required: true })}
                className="w-full px-4 py-3 bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-medium [color-scheme:dark]"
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
                  readOnly={Boolean(orderId)}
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
          <div className="p-5 border-b border-zinc-800/80">
            <h2 className="font-semibold text-white">Items</h2>
            {receiving && <p className="mt-1 text-sm text-zinc-400">Enter the quantity received for this bill. Use 0 to leave an item for a later bill.</p>}
          </div>
          <div className="overflow-x-auto px-5 pb-5 pt-2">
            <table className="w-full text-left font-medium">
              <thead className="text-xs uppercase tracking-wider text-zinc-400 font-semibold">
                <tr>
                  <th className="py-4 min-w-[180px]">Item</th>
                  <th className="px-3 py-4 w-[110px]">Qty</th>
                  <th className="px-3 py-4 w-[130px]">Purch. Rate (₹)</th>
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
                      {orderId ? <>
                        <input type="hidden" {...register(`items.${index}.itemId`)} />
                        <p className="text-sm">{watchItems[index]?.name}</p>
                      </> : <select
                        {...register(`items.${index}.itemId`)}
                        onChange={(e) => {
                          register(`items.${index}.itemId`).onChange(e); // Trigger RHF
                          handleItemSelect(index, e.target.value);
                        }}
                        className="w-full min-w-[80px] px-3 py-2 text-sm font-medium bg-zinc-900/60 border border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white transition-colors"
                      >
                        <option value="">Select Item</option>
                        <option value="walk-in">Custom Item</option>
                        {inventoryItems.map(item => (
                          <option key={item.id} value={item.id}>{itemDisplayName(item)}</option>
                        ))}
                      </select>}
                      {!orderId && (watchItems[index]?.itemId === 'walk-in' || watchItems[index]?.itemId === '') ? (
                         <input 
                           {...register(`items.${index}.name`)}
                           readOnly={Boolean(orderId)}
                           placeholder="Type custom name"
                           className="w-full mt-2 px-3 py-2 text-xs font-medium tracking-wide bg-zinc-900 border border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 text-zinc-300"
                         />
                      ) : (
                         <input type="hidden" {...register(`items.${index}.name`)} />
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number" step="0.000001" min={receiving ? 0 : 0.000001} max={receiving ? field.quantity : undefined}
                        readOnly={Boolean(orderId) && !receiving}
                        aria-label={receiving ? `Quantity received for ${field.name}, line ${(field.orderLineIndex ?? index) + 1}` : undefined}
                        {...register(`items.${index}.quantity`, {
                          valueAsNumber: true,
                          onChange: receiving ? (event) => updateReceiptDiscount(index, event.target.valueAsNumber) : undefined,
                        })}
                        className="w-full min-w-[80px] px-3 py-2 text-sm font-medium bg-zinc-900/60 border border-zinc-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white transition-colors"
                      />
                      {receiving && <p className="mt-1 text-xs text-zinc-400">{field.quantity} remaining</p>}
                      {item && (!orderId || receiving) && <AlternateQuantity key={item.id} item={item} onUse={quantity => {
                        setValue(`items.${index}.quantity`, quantity, { shouldValidate: true });
                        if (receiving) updateReceiptDiscount(index, quantity);
                      }} />}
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
                      {!orderId && <button
                        type="button"
                        onClick={() => remove(index)}
                        className="text-zinc-500 hover:text-red-400 p-2 transition-colors rounded-lg hover:bg-red-500/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!orderId && <div className="p-5 border-t border-zinc-800/80 bg-zinc-900/40">
            <button
              type="button"
              onClick={() => append({ itemId: '', name: '', quantity: 1, rate: 0, discount: 0, taxRate: 18, taxAmount: 0, totalAmount: 0, netAmount: 0 })}
              className="flex items-center gap-2 text-sm font-semibold text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 px-4 py-2 rounded-lg transition-colors border border-emerald-500/20"
            >
              <Plus className="h-4 w-4" /> Add Line Item
            </button>
          </div>}
        </div>

        {/* Footer Totals */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-20">
          <div className="bg-[#141414] p-6 rounded-2xl shadow-sm border border-zinc-800 space-y-4 h-fit relative">
            <h3 className="font-semibold text-white border-b border-zinc-800/80 pb-3 uppercase tracking-wider text-xs">Supplier payment</h3>
            <div className="space-y-3 pt-2">
              <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Amount Paid (₹)</label>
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
                <span>To be Paid later</span>
                <span className="text-white font-semibold"><AnimatedNumber value={Math.max(0, grandTotal - (watchAmountPaid || 0))} format="currency" /></span>
              </p>
            )}
          </div>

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
                disabled={isSubmitting || isScanning}
                className="flex-1 sm:flex-none px-6 sm:px-8 py-2.5 flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-zinc-950 bg-emerald-500 rounded-xl hover:bg-emerald-400 disabled:opacity-50 transition-all active:scale-[0.98] shadow-[0_0_20px_rgba(84,214,140,0.25)]"
              >
                <Save className="h-4 w-4" />
                {isSubmitting ? 'Saving...' : (editId ? 'Update Bill' : 'Save Purchase Bill')}
              </button>
              <button type="submit" value="request-approval" disabled={isSubmitting || isScanning}
                className="rounded-xl border border-zinc-700 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">
                Request approval
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
