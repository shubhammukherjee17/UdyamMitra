'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { workspaceRevision } from '@/lib/workspace/revision';

type Props = {
  customer: boolean;
  initialName?: string;
  phone?: string;
  address?: string;
  close: () => void;
  select: (id: string, price: number, tax: number, name: string) => void;
};

export function QuickCreate({ customer, initialName, phone, address, close, select }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const busy = useRef(false);
  const { business, checkPermission } = useAuth();
  const [product, setProduct] = useState(!['services', 'software'].includes(business?.industry ?? ''));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy.current) return;
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get('name')).trim();
    if (!name) return setError('Enter a name.');
    const store = useMasterDataStore.getState();
    if (!store.dataReady || store.isLoading || !checkPermission(customer ? 'parties' : 'inventory', 'edit')) {
      return setError('Check your workspace access and wait for your records to load.');
    }
    const duplicate = customer
      ? store.parties.some(p => p.type === 'customer' && p.name.trim().toLowerCase() === name.toLowerCase())
      : store.items.some(i => i.name.trim().toLowerCase() === name.toLowerCase());
    if (duplicate) return setError('This name already exists. Choose it from the list or use a distinct name.');
    const current = workspaceRevision.capture();
    busy.current = true;
    setSaving(true);
    setError('');
    try {
      const price = Number(fields.get('price'));
      const tax = Number(fields.get('tax'));
      const id = customer
        ? await store.addParty({ type: 'customer', name, phone: String(fields.get('phone')).trim(),
          email: '', billingAddress: address ?? '', shippingAddress: '', openingBalance: 0 })
        : await store.addItem({ name, description: '', type: product ? 'product' : 'service',
          unit: String(fields.get('unit')), purchasePrice: Number(fields.get('cost')),
          salePrice: price, taxRate: tax, openingStock: product ? Number(fields.get('stock')) : 0, lowStockAlertLimit: 0 });
      if (current()) select(id, price, tax, name);
    } catch {
      if (current()) setError('Could not save. Check your connection and permissions. The invoice is still here.');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  return <dialog ref={dialog} aria-labelledby="quick-title" onCancel={event => {
    event.preventDefault();
    if (!busy.current) close();
  }} className="m-auto w-[min(94vw,28rem)] max-h-[90dvh] overflow-y-auto rounded-2xl border border-zinc-700 bg-zinc-950 p-5 text-white backdrop:bg-black/75">
    <form onSubmit={submit} className="space-y-4">
      <h2 className="text-xl font-semibold" id="quick-title">{customer ? 'New customer' : 'New item or service'}</h2>
      <p className="text-sm text-zinc-400">This saves to {customer ? 'Parties' : 'Inventory'} immediately. Your invoice stays open for review.</p>
      <fieldset disabled={saving} className="grid min-w-0 gap-4 text-sm [&_label]:grid [&_label]:min-w-0 [&_label]:gap-1 [&_input]:w-full [&_select]:w-full [&_input]:rounded-lg [&_select]:rounded-lg [&_input]:bg-zinc-800 [&_select]:bg-zinc-800 [&_input]:p-3 [&_select]:p-3 [&_input]:text-base [&_select]:text-base">
        {!customer && <label>Item type<select value={product ? 'product' : 'service'} onChange={e => setProduct(e.target.value === 'product')}>
          <option value="product">Product · track stock</option><option value="service">Service · no stock</option>
        </select></label>}
        <label>{customer ? 'Customer name' : 'Item name'}<input name="name" required maxLength={150} defaultValue={initialName} /></label>
        {customer ? <label>Phone (optional)<input name="phone" type="tel" maxLength={50} defaultValue={phone} /></label> : <>
          <label>Sale price before GST (₹)<input name="price" inputMode="decimal" type="number" required min="0.01" max="1000000000" step="0.01" /></label>
          <div className="grid grid-cols-2 gap-3">
            <label>GST rate<select name="tax" required defaultValue="">
              <option value="">Choose</option>
              {[0, 5, 12, 18, 28].map(rate => <option value={rate} key={rate}>{rate}%</option>)}
            </select></label>
            <label>Unit<select name="unit" key={String(product)}>
              {(product ? ['PCS', 'KG', 'LTR', 'BOX', 'MTR'] : ['HRS', 'PCS']).map(unit => <option key={unit}>{unit}</option>)}
            </select></label>
          </div>
          {product && <>
            <label>Stock before this sale<input name="stock" type="number" inputMode="decimal" required min="0.000001" step="0.000001" max="1000000" /></label>
            <label>Cost per unit (₹)<input name="cost" type="number" inputMode="decimal" required min="0" max="1000000000" step="0.01" /></label>
          </>}
        </>}
        {error && <p role="alert" className="text-red-300">{error}</p>}
        <div className="flex justify-end gap-4">
          <button type="button" onClick={close}>Cancel</button>
          <button className="rounded-xl bg-emerald-400 p-3 font-semibold text-black">{saving ? 'Saving…' : customer ? 'Save customer' : 'Save and select'}</button>
        </div>
      </fieldset>
    </form>
  </dialog>;
}
