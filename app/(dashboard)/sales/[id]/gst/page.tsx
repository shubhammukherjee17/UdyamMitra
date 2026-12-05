'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth, usePermission } from '@/hooks/useAuth';
import { auth } from '@/lib/firebase/config';
import { gstStates, gstUnits } from '@/lib/reports/gstr1';
import { type GstDocument, type GstDocumentRequest, type GstKind } from '@/lib/gst/documents';
import { isPostedTransaction } from '@/lib/parties/ledger';
import { useTransactionStore } from '@/store/useTransactionStore';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { downloadJSON } from '@/utils/export';
import type { Business, Item, Party, Transaction } from '@/types';

const field = 'rounded-lg border border-white/15 bg-[#111] px-3 py-2 text-sm text-white [color-scheme:dark] disabled:opacity-50';
const panel = 'space-y-4 rounded-xl border border-white/10 bg-[#141414] p-5';

async function request(query: URLSearchParams, body?: GstDocumentRequest, signal?: AbortSignal) {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to access GST documents.');
  const response = await fetch(`/api/gst-documents?${query}`, {
    method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined, signal,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Could not access the GST document.');
  return result as GstDocument | null;
}

export default function InvoiceGstPage() {
  const { id } = useParams<{ id: string }>();
  const { business, businessId } = useAuth();
  const canEdit = usePermission('sales', 'edit');
  const partiesAccess = usePermission('parties');
  const { transactions, isLoading } = useTransactionStore();
  const { parties, items } = useMasterDataStore();
  const [kind, setKind] = useState<GstKind>('einvoice');
  const invoice = transactions.find(row => row.id === id && row.type === 'sale_invoice');
  if (!partiesAccess) return <p className="p-6 text-zinc-400">Parties view access is required for this workflow.</p>;
  if (!businessId || !business || !invoice) return <p className="p-6 text-zinc-400">{isLoading ? 'Loading invoice…' : 'Invoice unavailable.'}</p>;
  if (!isPostedTransaction(invoice)) return <p className="p-6 text-zinc-400">Choose a posted sales invoice.</p>;

  return <main className="mx-auto max-w-5xl space-y-5 pb-12 pt-4 text-white">
    <Link href={`/sales/${encodeURIComponent(id)}`} className="text-emerald-300 underline">Back to invoice</Link>
    <h1 className="text-3xl font-semibold">GST documents for {invoice.number}</h1>
    <div className="flex gap-2">
      <button type="button" className={field} aria-pressed={kind === 'einvoice'} onClick={() => setKind('einvoice')}>E-invoice</button>
      <button type="button" className={field} aria-pressed={kind === 'eway'} onClick={() => setKind('eway')}>E-way bill</button>
    </div>
    <DocumentForm key={`${businessId}:${id}:${kind}`} {...{ businessId, kind, invoice, business, canEdit, items }}
      party={parties.find(party => party.id === invoice.partyId)} />
  </main>;
}

function DocumentForm({ businessId, kind, invoice, business, party, canEdit, items }: {
  businessId: string; kind: GstKind; invoice: Transaction; business: Business; party?: Party; canEdit: boolean; items: Item[];
}) {
  const isRoad = kind === 'eway';
  const invoiceId = invoice.id;
  const [data, setData] = useState<GstDocument | null>();
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void request(new URLSearchParams({ businessId, invoiceId, kind }), undefined, controller.signal).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch((error: Error) => { if (!controller.signal.aborted) setLoadError(error.message); });
    return () => controller.abort();
  }, [businessId, invoiceId, kind, refresh]);

  async function send(input: GstDocumentRequest, message: string) {
    if (busy || !canEdit) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setData(await request(new URLSearchParams(), input));
      setNotice(message);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not update the document.');
    } finally { setBusy(false); }
  }

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const details = new FormData(event.currentTarget);
    const value = (name: string) => String(details.get(name) ?? '');
    const address = (name: 'seller' | 'buyer') => ({ street: value(`${name}-street`), city: value(`${name}-city`), pin: value(`${name}-pin`) });
    void send({
      action: 'prepare', businessId, invoiceId, kind, seller: address('seller'), buyer: address('buyer'), placeOfSupply: value('pos'),
      lines: invoice.items.map((_, index) => ({ hsn: value(`hsn-${index}`), unit: value(`unit-${index}`), service: value(`service-${index}`) === 'service' })),
      ...(isRoad ? { vehicle: value('vehicle'), distance: Number(value('distance')) } : {}),
    }, 'GST payload prepared.');
  }

  const input = data?.input;
  return <section className={panel}>
    <h2 className="text-xl font-semibold">{isRoad ? 'E-way bill · regular B2B road shipment' : 'E-invoice · regular domestic B2B sale'}</h2>
    <p className="text-sm text-zinc-400">Download the request JSON for your authorized portal or provider. Record its result here after submission.</p>
    <p className="text-sm text-zinc-300">Supplier · {business.name} · {business.gstin || 'GSTIN missing'}<br />Customer · {party?.name || invoice.partyName} · {party?.gstin || 'GSTIN missing'}</p>
    {data === undefined && !loadError && <p role="status">Loading document…</p>}
    {loadError && <div><p role="alert" className="text-red-300">{loadError}</p>
      <button className={field} onClick={() => { setLoadError(''); setRefresh(value => value + 1); }}>Retry lookup</button></div>}
    {error && <p role="alert" className="text-red-300">{error}</p>}
    {notice && <p role="status" className="text-emerald-300">{notice}</p>}
    {data?.status === 'rejected' && <p className="text-amber-200">Portal rejection · {data.note}</p>}
    {data?.outcome && <p>Official reference recorded · {data.outcome.reference} · {data.outcome.date}
      {data.outcome.acknowledgement && ` · Acknowledgement ${data.outcome.acknowledgement}`}</p>}
    {data !== undefined && !loadError && canEdit && data?.status !== 'recorded' && <form key={data?.version ?? 'new'} onSubmit={prepare}>
      <fieldset className="space-y-4" disabled={busy}>
        <div className="grid gap-4 sm:grid-cols-2">
          {(['seller', 'buyer'] as const).map(name => {
            const label = name === 'seller' ? 'Dispatch' : 'Destination';
            return <div key={name} className="grid gap-2">
              <label className="grid gap-1 text-sm">{label} street<input className={field} name={`${name}-street`} required maxLength={100}
                defaultValue={input?.[name].street ?? (name === 'seller' ? business.address : party?.billingAddress || invoice.customerAddress)} /></label>
              <label className="grid gap-1 text-sm">{label} city<input className={field} name={`${name}-city`} required maxLength={50} defaultValue={input?.[name].city} /></label>
              <label className="grid gap-1 text-sm">{label} PIN code<input className={field} name={`${name}-pin`} inputMode="numeric" pattern="[1-9][0-9]{5}" required defaultValue={input?.[name].pin} /></label>
            </div>;
          })}
        </div>
        <label className="grid max-w-sm gap-1 text-sm">Place of supply
          <select className={field} name="pos" required defaultValue={input?.placeOfSupply ?? party?.gstin?.slice(0, 2) ?? ''}>
            <option value="">Choose a state</option>
            {Array.from(gstStates, ([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
        {isRoad && <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">Vehicle number<input className={field} name="vehicle" required maxLength={15} defaultValue={input?.vehicle} /></label>
          <label className="grid gap-1 text-sm">Road distance (km)<input className={field} name="distance" required type="number" min="1" max="4000" defaultValue={input?.distance} /></label>
        </div>}
        {invoice.items.map((line, index) => {
          const item = items.find(item => item.id === line.itemId);
          return <div className="grid gap-2 sm:grid-cols-4" key={index}>
            <span className="self-end py-2 text-sm">{line.name}</span>
            <label className="grid gap-1 text-sm">HSN/SAC for line {index + 1}<input className={field} name={`hsn-${index}`} required maxLength={8} defaultValue={input?.lines[index]?.hsn} /></label>
            <label className="grid gap-1 text-sm">Supply for line {index + 1}
              <select className={field} name={`service-${index}`} defaultValue={input?.lines[index] ? (input.lines[index].service ? 'service' : 'goods') : item?.type === 'service' ? 'service' : 'goods'}>
                <option value="goods">Goods</option>{!isRoad && <option value="service">Service</option>}
              </select>
            </label>
            <label className="grid gap-1 text-sm">Unit for line {index + 1}
              <select className={field} name={`unit-${index}`} defaultValue={input?.lines[index]?.unit ?? (gstUnits.includes(item?.unit ?? '') ? item?.unit : '')}>
                <option value="">Choose unit</option>{gstUnits.map(unit => <option key={unit}>{unit}</option>)}
              </select>
            </label>
          </div>;
        })}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" required /> I confirmed the regular domestic B2B sale details.</label>
        <button type="submit" className={field}>Prepare GST payload</button>
      </fieldset>
    </form>}
    {data && data.status !== 'rejected' && <button className={field} onClick={() => downloadJSON(`${kind}-${invoice.number}`, data.payload)}>Download request JSON</button>}
    {data?.status === 'prepared' && canEdit && <div className="grid gap-5 border-t border-white/10 pt-4 sm:grid-cols-2">
      <form onSubmit={event => {
        event.preventDefault();
        const result = new FormData(event.currentTarget);
        void send({ action: 'record', version: data.version, businessId, invoiceId, kind, reference: String(result.get('reference')),
          date: String(result.get('date')), ...(!isRoad ? { acknowledgement: String(result.get('acknowledgement')) } : {}) }, 'Official reference recorded.');
      }}>
        <fieldset disabled={busy} className="grid gap-2">
          <label className="grid gap-1 text-sm">{isRoad ? 'E-way bill number' : 'Invoice Reference Number'}
            <input className={field} name="reference" required maxLength={isRoad ? 12 : 64} />
          </label>
          {!isRoad && <label className="grid gap-1 text-sm">Acknowledgement number<input className={field} name="acknowledgement" required maxLength={15} /></label>}
          <label className="grid gap-1 text-sm">Portal issue date<input className={field} type="date" name="date" required /></label>
          <button type="submit" className={field}>Record official reference</button>
        </fieldset>
      </form>
      <form onSubmit={event => {
        event.preventDefault();
        const note = String(new FormData(event.currentTarget).get('note') ?? '');
        void send({ action: 'reject', version: data.version, businessId, invoiceId, kind, note }, 'Portal rejection recorded.');
      }}>
        <fieldset disabled={busy} className="grid gap-2">
          <label className="grid gap-1 text-sm">Portal rejection reason<input className={field} name="note" maxLength={500} required /></label>
          <button type="submit" className={field}>Record rejection</button>
        </fieldset>
      </form>
    </div>}
  </section>;
}
