'use client';

import { useState } from 'react';
import { filingCalendar } from '@/lib/gst/calendar';
import { reconcileGstr2b, type ReconciliationRow } from '@/lib/gst/reconcile';
import { gstStates } from '@/lib/reports/gstr1';
import { useAuth, usePermission } from '@/hooks/useAuth';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useTransactionStore } from '@/store/useTransactionStore';
import { downloadCSV } from '@/utils/export';

const field = 'rounded-lg border border-white/15 bg-[#111] px-3 py-2 text-sm text-white [color-scheme:dark]';
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const amount = (value?: number) => value === undefined ? '—' : money.format(value / 100);

export default function GstReportsPage() {
  const { business } = useAuth();
  const canPurchase = usePermission('purchases');
  const canParties = usePermission('parties');
  const { transactions, isLoading } = useTransactionStore();
  const { parties, dataReady } = useMasterDataStore();
  const gstin = business?.gstin?.trim().toUpperCase() ?? '';
  const [month, setMonth] = useState(() => new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date()));
  const [state, setState] = useState('');
  const [frequency, setFrequency] = useState<'monthly' | 'qrmp'>('monthly');
  const [file, setFile] = useState<File>();
  const [result, setResult] = useState<ReturnType<typeof reconcileGstr2b>>();
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const calendar = filingCalendar(month, frequency, state || gstin.slice(0, 2));
  const rows = result?.rows.filter(row => !filter || row.status === filter) ?? [];
  const statuses = Array.from(new Set(result?.rows.map(row => row.status)));

  async function reconcile() {
    if (!file || !canPurchase || !canParties || !dataReady || isLoading || busy) return;
    setError('');
    setBusy(true);
    setResult(undefined);
    try {
      if (file.size > 4 * 1024 * 1024) throw new Error('Choose a GSTR-2B JSON file up to 4 MiB.');
      setResult(reconcileGstr2b(JSON.parse(await file.text()), gstin, month, transactions, parties));
      setFilter('');
      setPage(0);
    } catch (error) {
      setError(error instanceof SyntaxError ? 'The file is not valid JSON.' : (error as Error).message);
    } finally { setBusy(false); }
  }

  function exportRows(rows: ReconciliationRow[]) {
    downloadCSV(`gstr2b-review-${month}`, rows.map(row => ({ GSTIN: row.gstin, Document: row.number, Date: row.date, Status: row.status,
      'Books taxable': row.book ? row.book.taxable / 100 : '', '2B taxable': row.portal ? row.portal.taxable / 100 : '',
      'Books tax': row.book ? row.book.tax / 100 : '', '2B tax': row.portal ? row.portal.tax / 100 : '', '2B ITC flag': row.portal?.eligibility ?? '', Note: row.note ?? '' })));
  }

  return <main className="mx-auto max-w-6xl space-y-6 pb-12 pt-4 text-white">
    <h1 className="text-3xl font-semibold">GST workspace</h1>
    <label className="inline-grid gap-1 text-sm">Return month
      <input className={field} type="month" value={month} disabled={busy} onChange={event => {
        setMonth(event.target.value); setResult(undefined); setError('');
      }} />
    </label>
    <section className="space-y-4 rounded-xl border border-white/10 bg-[#141414] p-5">
      <h2 className="text-lg font-semibold">Filing calendar</h2>
      <p className="text-sm text-zinc-400">Standard dates. Check the GST portal for extensions and state-specific notifications.</p>
      <div className="flex flex-wrap gap-4">
        <label className="grid gap-1 text-sm">Filing frequency
          <select className={field} value={frequency} onChange={event => setFrequency(event.target.value === 'qrmp' ? 'qrmp' : 'monthly')}>
            <option value="monthly">Monthly</option><option value="qrmp">Quarterly under QRMP</option>
          </select>
        </label>
        {frequency === 'qrmp' && <label className="grid gap-1 text-sm">Principal place of business
          <select className={field} value={state || gstin.slice(0, 2)} onChange={event => setState(event.target.value)}>
            <option value="">Choose state or union territory</option>
            {Array.from(gstStates, ([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>}
      </div>
      {calendar.map(row => <p key={row.form}><strong>{row.form}</strong> · <time dateTime={row.due}>{row.due}</time> · {row.detail}</p>)}
      <a className="text-sm text-emerald-300 underline" href="https://www.gst.gov.in/">Open GST portal</a>
    </section>
    {canPurchase && canParties && <section className="space-y-4 rounded-xl border border-white/10 bg-[#141414] p-5">
      <h2 className="text-lg font-semibold">GSTR-2B input tax credit review</h2>
      <p className="text-sm text-zinc-400">Compare regular B2B invoices from GSTR-2B with posted purchase bills. A matching amount does not establish ITC eligibility.</p>
      <label className="grid gap-1 text-sm">GSTR-2B JSON file
        <input type="file" accept=".json,application/json" disabled={busy} onChange={event => {
          setFile(event.target.files?.[0]); setResult(undefined); setError('');
        }} />
      </label>
      <button className={field} type="button" disabled={!file || busy || isLoading || !dataReady} onClick={() => void reconcile()}>
        Compare purchase bills
      </button>
      {error && <p role="alert" className="text-red-300">{error}</p>}
      {result && <>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">Status
            <select className={field} value={filter} onChange={event => { setFilter(event.target.value); setPage(0); }}>
              <option value="">All results</option>
              {statuses.map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
          {!!rows.length && <button className={field} type="button" onClick={() => exportRows(rows)}>Download comparison CSV</button>}
        </div>
        <p>{rows.length} comparison rows</p>
        {!!result.exceptions.length && <p className="break-words text-amber-200">Bills missing a valid GSTIN, date, or totals · {result.exceptions.join(', ')}</p>}
        {!!result.otherTables.length && <p className="text-zinc-400">Other GSTR-2B tables require separate review · {result.otherTables.join(', ')}</p>}
        {!!rows.length && <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead><tr>{['Supplier GSTIN', 'Document', 'Date', 'Status', 'Books taxable / tax', 'GSTR-2B taxable / tax'].map(label => <th className="p-2" key={label}>{label}</th>)}</tr></thead>
          <tbody>{rows.slice(page * 25, (page + 1) * 25).map(row => <tr key={row.key} className="border-t border-white/10">
            <td className="p-2">{row.gstin}</td><td className="p-2">{row.number}</td><td className="p-2">{row.date}</td>
            <td className="p-2">{row.status}{row.note && <div className="text-zinc-400">{row.note}</div>}</td>
            <td className="p-2">{amount(row.book?.taxable)} / {amount(row.book?.tax)}</td>
            <td className="p-2">{amount(row.portal?.taxable)} / {amount(row.portal?.tax)}</td>
          </tr>)}</tbody>
        </table></div>}
        <div className="flex gap-3">
          {page > 0 && <button className={field} onClick={() => setPage(page - 1)}>Previous page</button>}
          {(page + 1) * 25 < rows.length && <button className={field} onClick={() => setPage(page + 1)}>Next page</button>}
        </div>
      </>}
    </section>}
  </main>;
}
