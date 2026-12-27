'use client';

import { workspaceRevision } from '@/lib/workspace/revision';

import { useRef, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import Link from 'next/link';
import { invoiceBalanceDue, collectionCents } from '@/lib/sales/payment';
import type { Transaction } from '@/types';
import { useTransactionStore } from '@/store/useTransactionStore';
import { useNotificationStore } from '@/store/useNotificationStore';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';

type PaymentFormData = {
  amount: number;
};

export default function RecordPaymentPage() {
  const { id } = useParams<{ id: string }>();
  const { transactions, isLoading } = useTransactionStore();
  const invoice = transactions.find((row) => row.id === id && row.type === 'sale_invoice');
  if (isLoading) return <p className="p-8 text-center text-slate-500">Loading invoice…</p>;
  const balanceDue = invoice ? invoiceBalanceDue(invoice) : null;
  if (!invoice || balanceDue === null || balanceDue <= 0 || ['paid', 'cancelled', 'draft'].includes(invoice.status)) {
    const message = !invoice ? 'Invoice not found.' : invoice.status === 'draft' ? 'Post this invoice before recording a payment.' : invoice.status === 'cancelled'
      ? 'This invoice is cancelled.' : balanceDue === null ? 'The recorded invoice balance could not be verified.'
      : 'This invoice is already fully paid.';
    return (
      <div className="space-y-3 p-8 text-center text-white">
        <p>{message}</p>
        <Link href={invoice ? '/sales/' + id : '/sales'} className="text-emerald-400">
          {invoice ? 'Back to invoice' : 'Back to sales'}
        </Link>
      </div>
    );
  }
  return <PaymentForm key={id} invoice={invoice} balanceDue={balanceDue} />;
}

function PaymentForm({ invoice, balanceDue }: { invoice: Transaction; balanceDue: number }) {
  const router = useRouter();
  const recordSalePayment = useTransactionStore((state) => state.recordSalePayment);
  const addNotification = useNotificationStore((state) => state.addNotification);
  const requestId = useRef<string | null>(null);
  const submitting = useRef(false);
  const [saveError, setSaveError] = useState('');
  const { register, handleSubmit, reset, formState: { isSubmitting } } = useForm<PaymentFormData>({
    defaultValues: { amount: balanceDue },
  });

  const onSubmit = async ({ amount }: PaymentFormData) => {
    if (submitting.current) return;
    const isCurrent = workspaceRevision.capture();
    submitting.current = true;
    setSaveError('');
    try {
      collectionCents(amount);
      requestId.current ??= crypto.randomUUID();
      if (!await recordSalePayment({ invoiceId: invoice.id, amount, revision: invoice.saleRevision ?? 0, requestId: requestId.current }) || !isCurrent()) return;
      requestId.current = null;
      addNotification('Payment recorded successfully.', 'success');
      router.push('/sales/' + invoice.id);
    } catch (error) {
      if (isCurrent()) setSaveError(error instanceof Error ? error.message : 'Could not record the payment.');
    } finally {
      submitting.current = false;
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-24">
      <div className="flex items-center gap-4">
        <button
          onClick={() => router.back()}
          className="p-2 border border-white/5 bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white rounded-xl transition-colors"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Record Payment</h1>
          <p className="text-sm font-semibold text-slate-400">Invoice {invoice.number} • {invoice.partyName}</p>
        </div>
      </div>

      {saveError && <p role="alert" className="rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-300">{saveError}</p>}

      <form id="payment-form" onSubmit={handleSubmit(onSubmit, () => setSaveError('Enter a positive amount up to the balance due.'))} className="space-y-6">
        <div className="bg-[#141414] p-6 sm:p-8 rounded-2xl shadow-sm border border-zinc-800 relative">
          <div className="mb-8 p-4 bg-zinc-900/60 border border-zinc-800 rounded-xl flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold tracking-wider text-zinc-500 uppercase mb-1">Balance Due</p>
              <p className="text-2xl font-bold text-red-400">₹{balanceDue.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
            </div>
            <div className="text-right">
              <p className="text-xs font-semibold tracking-wider text-zinc-500 uppercase mb-1">Invoice Total</p>
              <p className="text-lg font-bold text-white">₹{invoice.grandTotal.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</p>
            </div>
          </div>

          <div className="max-w-md relative z-10">
            <div className="space-y-2">
              <label className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">Payment Amount Received <span className="text-red-400">*</span></label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500 font-bold">₹</span>
                <input 
                  type="number"
                  step="0.01"
                  min={0.01}
                  max={balanceDue}
                  disabled={isSubmitting}
                  {...register("amount", { required: true, valueAsNumber: true, min: 0.01, max: balanceDue })}
                  placeholder="0.00"
                  className="w-full pl-10 pr-4 py-3.5 text-xl bg-zinc-900/60 border border-zinc-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 text-white font-bold placeholder:text-zinc-600"
                />
              </div>
              <div className="flex justify-between items-center mt-2 px-1">
                <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-wider">
                  Cannot exceed balance due
                </p>
                <button
                  type="button"
                  disabled={isSubmitting} onClick={() => reset({ amount: balanceDue })}
                  className="text-[10px] font-semibold text-emerald-400 hover:text-emerald-300 uppercase tracking-wider transition-colors"
                >
                  Set to Max
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Action Bar */}
        <div className="fixed bottom-0 left-0 right-0 lg:left-64 bg-[#0a0a0a]/90 backdrop-blur-md border-t border-zinc-800/80 p-4 flex justify-end shadow-lg z-40">
          <div className="flex gap-4 max-w-4xl mx-auto w-full justify-end px-4">
            <button
              type="button"
              onClick={() => router.back()}
              className="px-6 py-2.5 text-sm font-semibold text-zinc-300 bg-zinc-900 border border-zinc-800 rounded-xl hover:bg-zinc-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-6 py-2.5 flex items-center gap-2 text-sm font-semibold text-zinc-950 bg-emerald-500 rounded-xl hover:bg-emerald-400 disabled:opacity-50 transition-all active:scale-[0.98] shadow-sm"
            >
              <CheckCircle2 className="h-4 w-4" />
              {isSubmitting ? 'Recording...' : 'Record Payment'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
