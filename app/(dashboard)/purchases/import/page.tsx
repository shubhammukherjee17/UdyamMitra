'use client';

import { useRef, useState, type ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, FileText, Loader2, UploadCloud, Zap } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { acceptedScans, scanWorkspaceFile } from '@/lib/ai/client';
import { receiptPreview } from '@/lib/ai/receipt';
import type { ReceiptResult } from '@/lib/ai/results';
import { workspaceRevision } from '@/lib/workspace/revision';
import { useTransactionStore } from '@/store/useTransactionStore';
import { useMasterDataStore } from '@/store/useMasterDataStore';

export default function AIImportPurchasesPage() {
  const router = useRouter();
  const { user, businessId } = useAuth();
  const requestId = useRef<string | null>(null);
  const parties = useMasterDataStore(state => state.parties);
  const busy = useRef(false);
  const [processing, setProcessing] = useState<'scan' | 'save'>();
  const [filename, setFilename] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<{ receipt: ReceiptResult; totals: ReturnType<typeof receiptPreview> }>();

  async function handleFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy.current) return;
    const isCurrent = workspaceRevision.capture();
    busy.current = true;
    setProcessing('scan');
    requestId.current = null;
    setPreview(undefined);
    setError('');
    setFilename(file.name);
    try {
      const receipt = await scanWorkspaceFile(file, 'document', user, businessId);
      const totals = receiptPreview(receipt);
      if (isCurrent()) setPreview({ receipt, totals });
    } catch (error) {
      if (isCurrent()) setError(error instanceof Error ? error.message : 'Could not scan this receipt.');
    } finally {
      busy.current = false;
      if (isCurrent()) setProcessing(undefined);
    }
  }

  async function saveDraft() {
    if (!preview || busy.current) return;
    const isCurrent = workspaceRevision.capture();
    const { receipt } = preview;
    busy.current = true;
    setProcessing('save');
    setError('');
    try {
      const name = receipt.vendorName?.toLocaleLowerCase('en-IN');
      const matchingVendors = name ? parties.filter(party => party.type === 'vendor' &&
        party.name.trim().toLocaleLowerCase('en-IN') === name) : [];
      requestId.current ??= crypto.randomUUID();
      const token = await user?.getIdToken();
      if (!token || !isCurrent()) return;
      const response = await fetch('/api/purchases/draft', {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ businessId, requestId: requestId.current, receipt,
          partyId: matchingVendors.length === 1 ? matchingVendors[0].id : 'walk-in' }),
      });
      if (!response.ok) throw new Error();
      const { invoice } = await response.json();
      const docId = invoice.id;
      if (isCurrent()) {
        useTransactionStore.setState(state => ({
          transactions: [invoice, ...state.transactions.filter(row => row.id !== docId)],
        }));
        setPreview(undefined);
        router.push(`/purchases/new?editId=${encodeURIComponent(docId)}`);
      }
    } catch {
      if (isCurrent()) setError('The draft could not be saved. Try again.');
    } finally {
      busy.current = false;
      if (isCurrent()) setProcessing(undefined);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-24 pt-4">
      <header className="flex items-center gap-4">
        <Link aria-label="Back to purchases" href="/purchases" className="rounded-full p-2 text-slate-400 hover:bg-white/5 hover:text-white"><ArrowLeft className="h-5 w-5" /></Link>
        <div>
          <h1 className="flex items-center gap-3 font-heading text-3xl font-semibold text-white"><Zap className="h-6 w-6 text-brand-primary" /> AI Receipt Scanner</h1>
          <p className="mt-1 text-sm text-zinc-400">Choosing a receipt starts scanning and may send the file or its text to NVIDIA. Remove private details first and review results before saving.</p>
        </div>
      </header>
      <div className="space-y-4 rounded-2xl border border-white/10 bg-[#0A0A0A] p-5 sm:p-8">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-brand-primary px-4 py-3 font-semibold text-black focus-within:ring-2 focus-within:ring-white has-[:disabled]:cursor-default has-[:disabled]:opacity-50">
            <UploadCloud className="h-5 w-5" /> Choose receipt
            <input aria-label="Choose receipt" type="file" accept={acceptedScans} onChange={handleFileUpload} disabled={Boolean(processing)} className="sr-only" />
          </label>
          <span className="text-sm text-zinc-400">PDF, PNG, JPEG, WebP, CSV or text, under 3 MB</span>
        </div>
        {filename && <p className="flex items-center gap-2 break-all text-sm text-zinc-300"><FileText className="h-4 w-4 shrink-0" />{filename}</p>}
        {processing === 'scan' && <p role="status" className="flex items-center gap-2 text-sm text-zinc-300"><Loader2 className="h-4 w-4 animate-spin" /> Scanning receipt…</p>}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      </div>
      {preview && (
        <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0A0A0A] p-5 sm:p-8" aria-labelledby="receipt-preview">
          <h2 id="receipt-preview" className="font-heading text-lg font-semibold text-white">Receipt preview</h2>
          <dl className="grid gap-3 text-sm text-zinc-300 sm:grid-cols-3">
            <div><dt className="text-zinc-400">Vendor</dt><dd>{preview.receipt.vendorName ?? 'Needs review'}</dd></div>
            <div><dt className="text-zinc-400">Invoice number</dt><dd>{preview.receipt.number ?? 'Needs review'}</dd></div>
            <div><dt className="text-zinc-400">Date</dt><dd>{preview.receipt.date ?? 'Needs review'}</dd></div>
          </dl>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-zinc-200">
              <thead><tr className="border-b border-white/10 text-zinc-400"><th scope="col" className="p-2">Item</th><th scope="col" className="p-2">Quantity</th><th scope="col" className="p-2">Unit rate</th><th scope="col" className="p-2">GST</th></tr></thead>
              <tbody>{preview.receipt.items.map((item, index) => <tr key={index} className="border-b border-white/10">
                <td className="p-2">{item.name}</td><td className="p-2">{item.quantity}</td><td className="p-2">₹{item.rate.toFixed(2)}</td>
                <td className="p-2">{item.taxRate === undefined ? 'Needs review' : `${item.taxRate}%`}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <p className="text-sm text-zinc-400">Check missing values in the bill editor. Saving this draft leaves stock and accounts untouched until you post the bill.</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={saveDraft} disabled={Boolean(processing)} className="rounded-xl bg-brand-primary px-4 py-2 font-semibold text-black disabled:opacity-50">
              {processing === 'save' ? 'Saving draft…' : 'Save draft and continue'}
            </button>
            <button type="button" onClick={() => { setPreview(undefined); setFilename(''); setError(''); }} disabled={Boolean(processing)}
              className="rounded-xl border border-white/10 px-4 py-2 text-zinc-200 disabled:opacity-50">Discard preview</button>
          </div>
        </section>
      )}
    </div>
  );
}
