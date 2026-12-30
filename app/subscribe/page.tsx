import { notFound } from 'next/navigation';
import Link from 'next/link';
import { isPlan, plans } from '@/lib/billing/plans';
import { gateway } from '@/lib/billing/razorpay';
import Checkout from './Checkout';

export const metadata = { title: 'Subscription checkout | UdyamMitra', robots: { index: false } };

export default async function Subscribe({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const { plan } = await searchParams;
  if (!isPlan(plan)) notFound();
  const selected = plans[plan];
  return <main className="mx-auto max-w-xl px-5 py-10 text-zinc-200 sm:py-20">
    <Link href="/#pricing" className="text-sm text-emerald-300">← UdyamMitra plans</Link>
    <div className="mt-6 rounded-3xl border border-white/10 bg-white/[.025] p-5 sm:p-8">
      <p className="mb-5 rounded-xl bg-amber-400/10 p-3 text-sm text-amber-200">Test mode only. No real money moves, and your paid access stays unchanged.</p>
      <h1 className="text-3xl font-semibold tracking-tight text-white">{selected.name} subscription</h1>
      <p className="my-4 text-xl">₹{(selected.amount / 100).toLocaleString('en-IN')} {selected.period} · {selected.cycles} test payments</p>
      <p className="text-sm leading-6 text-zinc-400">Razorpay hosts the payment page. Enter test contact details and select UPI AutoPay or another available recurring method there. The first test charge starts the subscription. It renews automatically until cancelled or all test payments are complete.</p>
      <Checkout key={plan} plan={plan} configured={!!gateway()} />
      <Link className="mt-6 block text-sm underline" href="/refund-policy">Test cancellations and refunds</Link>
    </div>
  </main>;
}
