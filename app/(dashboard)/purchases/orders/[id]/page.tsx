'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { usePermission } from '@/hooks/useAuth';
import { orderProgress } from '@/lib/purchases/orderProgress';
import { invoiceAmount } from '@/lib/sales/invoicePresentation';
import { useTransactionStore } from '@/store/useTransactionStore';

export default function PurchaseOrderPage() {
  const { id } = useParams<{ id: string }>();
  const { transactions, isLoading, transactionsReady } = useTransactionStore();
  const canEdit = usePermission('purchases', 'edit');
  const order = transactions.find(row => row.type === 'purchase_order' && row.id === id);
  if (!order) {
    return <p className="p-8 text-zinc-400">{isLoading ? 'Loading order…' : transactionsReady ? 'Purchase order not found.' : 'Could not load the purchase order.'}</p>;
  }

  const { bills, lines, canReceive } = orderProgress(order, transactions);
  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12 text-zinc-300">
      <Link href="/purchases/orders" className="text-sm text-zinc-400 hover:text-white">Back to Purchase Orders</Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Purchase Order {order.number}</h1>
          <p className="mt-1 text-sm">{order.partyName} · {order.date.slice(0, 10)}</p>
          <p className="mt-1 text-sm capitalize">{order.status.replaceAll('_', ' ')}</p>
        </div>
        {canEdit && canReceive && (
          <Link href={`/purchases/new?fromPo=${encodeURIComponent(order.id)}`} className="rounded-xl bg-brand-primary px-4 py-2 font-semibold text-black">Receive Items</Link>
        )}
      </div>
      {lines.length ? (
        <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-[#141414]">
          <table className="w-full text-left text-sm">
            <thead className="text-zinc-400">
              <tr>{['Item', 'Ordered', 'Received', 'Remaining'].map(label => <th key={label} scope="col" className="p-4">{label}</th>)}</tr>
            </thead>
            <tbody>
              {lines.map(({ line, ordered, received, remaining }, index) => (
                <tr key={index} className="border-t border-zinc-800">
                  <th scope="row" className="p-4 font-medium text-white">{line.name}</th>
                  <td className="p-4">{ordered / 1_000_000}</td>
                  <td className="p-4">{received / 1_000_000}</td>
                  <td className="p-4">{remaining / 1_000_000}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p role="alert">Received quantities could not be verified for this order.</p>}
      <section aria-labelledby="linked-bills" className="space-y-3">
        <h2 id="linked-bills" className="font-semibold text-white">Linked Purchase Bills</h2>
        {bills.length ? (
          <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800 bg-[#141414]">
            {bills.map(bill => (
              <li key={bill.id} className="flex flex-wrap justify-between gap-2 p-4 text-sm">
                <Link href={`/purchases/${encodeURIComponent(bill.id)}`} className="font-semibold text-brand-primary hover:underline">{bill.number}</Link>
                <span>{bill.date?.slice(0, 10)} · ₹{invoiceAmount(bill.grandTotal)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-zinc-400">No posted bills yet.</p>}
      </section>
    </div>
  );
}
