'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { usePermission } from '@/hooks/useAuth';
import { hasReturns, isEditablePurchaseBill, isPurchaseDraft, postedPaymentPaise } from '@/lib/parties/ledger';
import { invoiceBalanceDue } from '@/lib/sales/payment';
import { useTransactionStore } from '@/store/useTransactionStore';
import { ReturnPanel } from '@/components/transactions/ReturnPanel';

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

export default function PurchaseBillPage() {
  const { id } = useParams<{ id: string }>();
  const { transactions, isLoading } = useTransactionStore();
  const canEdit = usePermission('purchases', 'edit');
  const bill = transactions.find((row) => row.id === id && row.type === 'purchase_invoice');

  if (!bill) {
    return <p className="p-8 text-zinc-400">{isLoading ? 'Loading purchase…' : 'Purchase bill not found.'}</p>;
  }

  const draft = isPurchaseDraft(bill);
  const due = invoiceBalanceDue(bill);
  const order = transactions.find(row => row.id === bill.linkedPurchaseBillId && row.type === 'purchase_order');
  return (
    <div className="mx-auto max-w-4xl space-y-6 py-6 text-zinc-300">
      <Link href="/purchases" className="text-sm text-zinc-400 hover:text-white">Back to purchases</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">{bill.number}</h1>
          <p className="mt-1">{bill.partyName} · <time dateTime={bill.date}>{bill.date.slice(0, 10)}</time></p>
          <p className="mt-1 text-sm capitalize">{draft ? 'Draft' : bill.status.replaceAll('_', ' ')}</p>
          {order && <Link href={`/purchases/orders/${encodeURIComponent(order.id)}`} className="mt-1 inline-block text-sm text-brand-primary hover:underline">Purchase order {order.number}</Link>}
        </div>
        {canEdit && isEditablePurchaseBill(bill) && (
          <Link href={`/purchases/new?editId=${encodeURIComponent(bill.id)}`} className="rounded-xl bg-brand-primary px-4 py-2 text-sm font-semibold text-black">
            {draft ? 'Review draft' : 'Edit bill'}
          </Link>
        )}
      </div>
      <div className="overflow-x-auto rounded-2xl border border-zinc-800 bg-[#141414]">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-800 text-zinc-400">
            <tr><th className="p-4">Item</th><th className="p-4">Quantity</th><th className="p-4">Tax</th><th className="p-4 text-right">Amount</th></tr>
          </thead>
          <tbody className="divide-y divide-zinc-800">
            {bill.items.map((item, index) => (
              <tr key={index}>
                <td className="p-4">{item.name}</td><td className="p-4">{item.quantity}</td>
                <td className="p-4">{rupees.format(item.taxAmount)}</td>
                <td className="p-4 text-right">{rupees.format(item.totalAmount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="ml-auto grid w-fit grid-cols-2 gap-x-8 gap-y-2 text-sm">
        <dt>Total</dt><dd className="text-right text-white">{rupees.format(bill.grandTotal)}</dd>
        {!draft && <>
          <dt>Amount paid</dt><dd className="text-right">{rupees.format(postedPaymentPaise(bill) / 100)}</dd>
          {hasReturns(bill) && <><dt>Return debit</dt><dd className="text-right">{rupees.format(bill.returnedTotal ?? 0)}</dd></>}
          {due !== null && <><dt>Balance due</dt><dd className="text-right">{rupees.format(due)}</dd></>}
        </>}
      </dl>
      {canEdit && !draft && bill.status !== 'cancelled' && due !== null && due > 0 &&
        <SupplierPayment key={bill.id} id={bill.id} due={due} revision={bill.purchaseRevision ?? 0} />}
      <ReturnPanel key={bill.id} source={bill} canEdit={canEdit} />
    </div>
  );
}

function SupplierPayment({ id, due, revision }: { id: string; due: number; revision: number }) {
  const save = useTransactionStore(state => state.recordPurchasePayment);
  const request = useRef<{ amount: number; requestId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  return (
    <form className="flex flex-wrap items-end justify-end gap-3" onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      const form = event.currentTarget;
      const amount = Number(new FormData(form).get('amount'));
      if (request.current?.amount !== amount) request.current = { amount, requestId: crypto.randomUUID() };
      setBusy(true);
      setMessage('');
      try {
        if (await save({ invoiceId: id, revision, ...request.current })) {
          request.current = null;
          form.reset();
          setMessage('Payment recorded.');
        }
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'Could not record payment.');
      } finally {
        setBusy(false);
      }
    }}>
      <label className="text-sm">Supplier payment (₹)
        <input type="number" name="amount" min="0.01" max={due} step="0.01" required disabled={busy}
          className="mt-1 block rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2" />
      </label>
      <button disabled={busy} className="rounded-xl bg-brand-primary px-4 py-2 text-sm font-semibold text-black disabled:opacity-50">
        {busy ? 'Saving…' : 'Record supplier payment'}
      </button>
      <p role="status" className="w-full text-right text-sm">{message}</p>
    </form>
  );
}
