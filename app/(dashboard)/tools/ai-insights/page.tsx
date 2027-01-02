'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useBookToday } from '@/hooks/useBookToday';
import { useAuth } from '@/hooks/useAuth';
import { postWorkspaceAI } from '@/lib/ai/client';
import { assistantSales } from '@/lib/parties/ledger';
import { useTransactionStore } from '@/store/useTransactionStore';

type Commentary = { summary: string; observations: string[]; recommendations: string[] };
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

export default function AIInsightsPage() {
  const { user, businessId } = useAuth();
  const { access, transactions, transactionsReady, isLoading, fetchTransactions } = useTransactionStore();
  const allowed = access?.businessId === businessId && (access?.scope === 'owner' || access?.scope === 'both');
  const ready = allowed && transactionsReady && !isLoading;
  const today = useBookToday();
  const report = useMemo(() => ready ? assistantSales(transactions, new Date(today + 'T00:00:00+05:30'), true)
    : undefined, [ready, transactions, today]);
  const [answer, setAnswer] = useState<{ report: typeof report; text: Commentary }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const result = answer?.report === report ? answer?.text : undefined;

  async function analyze() {
    if (!report || pending || !businessId) return;
    setPending(true);
    setError('');
    setAnswer(undefined);
    try {
      const { month, documents, monthly, purchaseDocuments, netPurchases } = report;
      const response = await postWorkspaceAI('/api/ai/financial-intelligence', user, businessId, {
        consent: true,
        totals: { month, documents, netSalesINR: monthly / 100, purchaseDocuments, netPurchasesINR: netPurchases / 100 },
      });
      setAnswer({ report, text: response.insights });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis unavailable. Please retry.');
    } finally {
      setPending(false);
    }
  }

  return <div className="mx-auto max-w-3xl space-y-6 py-6 pb-28 text-zinc-200">
    <h1 className="text-3xl font-semibold text-white">AI Financial Insights</h1>
    <p>Review your figures locally. Cloud commentary is optional.</p>
    {!allowed ? <p>Sales and purchase access are required for this overview.</p>
      : isLoading ? <p role="status">Loading ledger…</p>
      : !report ? <p>Complete totals unavailable. Check document dates, amounts and GST in Reports. <button className="underline" onClick={() => void fetchTransactions()}>Reload ledger</button></p>
      : !report.documents && !report.purchaseDocuments ? <p>No posted sales or purchases for {report.month} (IST). Add an invoice or bill to begin.</p>
      : <>
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5 space-y-4">
          <h2 className="text-xl font-semibold">Document month · {report.month} (IST)</h2>
          <div className="grid gap-5 sm:grid-cols-2">
            {([['Net sales', report.documents, report.monthly], ['Net purchases', report.purchaseDocuments, report.netPurchases]] as const)
              .map(([label, count, amount]) => <div key={label}>
                <p>{label} · {count} documents</p>
                <strong className="text-xl text-emerald-300 break-all">{currency.format(amount / 100)}</strong>
              </div>)}
          </div>
          <p className="text-sm">Sales revenue excluding GST · {report.revenue.monthly === null
            ? 'Review invoice subtotals and discounts' : currency.format(report.revenue.monthly / 100)} (local only)</p>
          <p className="text-sm">Loaded invoices and bills including tax, less credit and debit notes. Excludes drafts, cancellations and payments. These figures do not measure profit or cash flow.</p>
          <Link href="/reports" className="block underline">Review records in Reports</Link>
        </section>
        <p>Choosing analysis sends only the month, two document counts and tax-inclusive net sales and purchases to NVIDIA. No party names, invoices or notes are included. Manage cloud AI in <Link className="underline" href="/account">Account &amp; privacy</Link>.</p>
        <button disabled={pending} onClick={analyze} className="rounded-xl bg-emerald-400 p-3 font-semibold text-black disabled:opacity-60">
          {pending ? 'Requesting commentary…' : 'Send totals to NVIDIA for analysis'}
        </button>
      </>}
    {error && <p role="alert">{error}</p>}
    {result && <section className="space-y-3 rounded-xl border border-zinc-800 p-5 break-words">
      <h2 className="font-semibold">AI suggestions · verify before acting</h2>
      <p>{result.summary}</p>
      <ul className="list-disc pl-5">{[...result.observations, ...result.recommendations].map((line, i) => <li key={i}>{line}</li>)}</ul>
    </section>}
  </div>;
}
