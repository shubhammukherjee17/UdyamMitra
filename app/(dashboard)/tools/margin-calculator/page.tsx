'use client';

import { useRef, useState } from 'react';
import { Calculator, Tag } from 'lucide-react';
import { usePermission } from '@/hooks/useAuth';
import { calculateMargin, type MarginInput } from '@/lib/inventory/marginCalculator';
import { workspaceRevision } from '@/lib/workspace/revision';
import { useMasterDataStore } from '@/store/useMasterDataStore';

const initial: MarginInput = { cost: '100', gst: '18', target: '15', paid: '10', free: '0', mode: 'markup', basis: 'inclusive' };
const fieldClass = 'w-full rounded-xl border border-white/10 bg-[#111] px-3 py-2.5 text-white [color-scheme:dark]';
const labelClass = 'grid gap-2 text-sm font-medium text-zinc-300';
const cardClass = 'min-w-0 space-y-5 rounded-2xl border border-white/10 bg-[#0A0A0A] p-5 sm:p-6';
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const percent = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const money = (paise: number) => currency.format(paise / 100);

function compute(values: MarginInput) {
  try {
    return { result: calculateMargin(values), error: '' };
  } catch (error) {
    return { result: null, error: error instanceof Error ? error.message : 'Check the entered values.' };
  }
}

export default function MarginCalculatorPage() {
  const canViewInventory = usePermission('inventory');
  const canEditInventory = usePermission('inventory', 'edit');
  const { items, updateItem } = useMasterDataStore();
  const [values, setValues] = useState(initial);
  const [selectedItemId, setSelectedItemId] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<{ message: string; error?: boolean }>();
  const busy = useRef(false);
  const { result, error } = compute(values);
  const selectedItem = canViewInventory ? items.find(item => item.id === selectedItemId && item.type === 'product') : undefined;
  const targetLabel = values.mode === 'margin' ? 'gross margin' : 'markup';
  const matchesCatalogTax = selectedItem && Number(values.gst) === selectedItem.taxRate;

  function change<Key extends keyof MarginInput>(field: Key, value: MarginInput[Key]) {
    setValues(current => ({ ...current, [field]: value }));
    setSaveStatus(undefined);
  }

  function selectItem(id: string) {
    setSelectedItemId(id);
    setSaveStatus(undefined);
    const item = items.find(row => row.id === id && row.type === 'product');
    if (item) setValues(current => ({
      ...current, basis: 'exclusive', cost: String(item.purchasePrice ?? ''), gst: String(item.taxRate ?? ''),
    }));
  }

  async function applyPrice() {
    if (!canEditInventory || !selectedItem || !result || result.zeroCost || !matchesCatalogTax || busy.current) return;
    const salePrice = result.regular.exclusive / 100;
    const salePercent = Math.round((salePrice - selectedItem.purchasePrice) / selectedItem.purchasePrice * 1000) / 10;
    const fields = selectedItem.purchasePrice > 0 && Number.isFinite(salePercent) ? { salePrice, salePercent } : { salePrice };
    const isCurrent = workspaceRevision.capture();
    busy.current = true;
    setSaving(true);
    setSaveStatus(undefined);
    try {
      await updateItem(selectedItem.id, fields);
      if (isCurrent()) setSaveStatus({ message: `Saved ${money(result.regular.exclusive)} before GST for ${selectedItem.name}.` });
    } catch {
      if (isCurrent()) setSaveStatus({ error: true, message: 'The price could not be saved. Check your connection and access, then try again.' });
    } finally {
      busy.current = false;
      if (isCurrent()) setSaving(false);
    }
  }

  function numberField(field: 'cost' | 'gst' | 'target' | 'paid' | 'free', label: string, integer = false) {
    return <label className={labelClass}>{label}
      <input type="text" inputMode={integer ? 'numeric' : 'decimal'} maxLength={16} className={fieldClass}
        value={values[field]} onChange={event => change(field, event.target.value)} />
    </label>;
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="flex items-center gap-3 font-heading text-2xl font-semibold text-white"><Calculator className="h-6 w-6 text-brand-primary" /> Margin &amp; Scheme Calculator</h1>
        <p className="mt-2 text-sm text-zinc-400">Calculate a selling price and compare the effect of giving away free units.</p>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className={cardClass} aria-labelledby="pricing-inputs">
          <h2 id="pricing-inputs" className="font-semibold text-white">Pricing inputs</h2>
          <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">
            <label className={labelClass}>Pricing method
              <select value={values.mode} onChange={event => change('mode', event.target.value as MarginInput['mode'])} className={fieldClass}>
                <option value="markup">Markup on cost</option>
                <option value="margin">Gross margin on sales</option>
              </select>
            </label>
            {numberField('target', values.mode === 'margin' ? 'Target gross margin (%)' : 'Target markup (%)')}
            {numberField('cost', 'Purchase price (₹)')}
            <label className={labelClass}>Purchase price basis
              <select value={values.basis} onChange={event => change('basis', event.target.value as MarginInput['basis'])} className={fieldClass}>
                <option value="inclusive">Includes GST</option>
                <option value="exclusive">Excludes GST</option>
              </select>
            </label>
            {numberField('gst', 'GST rate (%)')}
          </fieldset>
          <fieldset disabled={saving} className="grid gap-4 border-t border-white/10 pt-4 sm:grid-cols-2">
            <legend className="mb-3 pr-3 text-sm font-semibold text-white">Buy X, get Y free</legend>
            {numberField('paid', 'Paid quantity', true)}
            {numberField('free', 'Free quantity', true)}
          </fieldset>
          {canViewInventory && <div className="space-y-3 border-t border-white/10 pt-4">
            <label className={labelClass}>Catalog product
              <select value={selectedItemId} onChange={event => selectItem(event.target.value)} disabled={saving} className={fieldClass}>
                <option value="">Enter prices manually</option>
                {items.filter(item => item.type === 'product').map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            {selectedItem && <p className="text-sm text-zinc-400">Catalog cost and selling prices are before GST.</p>}
            {selectedItem && canEditInventory && <>
              {result && !matchesCatalogTax && <p className="text-sm text-amber-200">Match the product’s GST rate before applying the price.</p>}
              <button type="button" disabled={saving || !result || result.zeroCost || !matchesCatalogTax} onClick={() => void applyPrice()}
                className="rounded-xl bg-brand-primary px-4 py-2.5 text-sm font-semibold text-black disabled:opacity-40">
                {saving ? 'Saving price…' : 'Apply regular price before GST'}
              </button>
            </>}
            {saveStatus && <p role={saveStatus.error ? 'alert' : 'status'} className={saveStatus.error ? 'text-sm text-red-300' : 'text-sm text-emerald-300'}>{saveStatus.message}</p>}
          </div>}
        </section>
        <section className={cardClass} aria-labelledby="pricing-results">
          <h2 id="pricing-results" className="font-semibold text-white">Pricing results</h2>
          {error && <p role="alert" className="rounded-xl bg-red-500/10 p-4 text-sm text-red-200">{error}</p>}
          {result && <>
            <dl className="grid grid-cols-2 gap-4">
              <div className="col-span-2">
                <dt className="text-sm text-zinc-300">Selling price including GST</dt>
                <dd className="break-words font-heading text-4xl font-semibold text-brand-primary">{money(result.regular.inclusive)}</dd>
              </div>
              <div><dt className="text-sm text-zinc-400">Selling price before GST</dt><dd className="font-semibold text-white">{money(result.regular.exclusive)}</dd></div>
              <div><dt className="text-sm text-zinc-400">Purchase cost before GST</dt><dd className="font-semibold text-white">{money(result.cost)}</dd></div>
              <div><dt className="text-sm text-zinc-400">Profit per unit before GST</dt><dd className="font-semibold text-white">{money(result.profit)}</dd></div>
            </dl>
            <p className="text-sm text-zinc-400">{result.zeroCost
              ? 'At zero cost, the break-even price is ₹0.00. Set a positive selling price separately.'
              : `The price before GST is rounded up to the next paise when needed to meet your target ${targetLabel}.`}</p>
            {result.scheme && <div className="space-y-3 rounded-xl border border-white/10 bg-[#111] p-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-white"><Tag className="h-4 w-4 text-sky-400" /> Scheme impact</h3>
              <dl className="grid gap-3 sm:grid-cols-2">
                <div><dt className="text-sm text-zinc-400">Effective {targetLabel} at regular price</dt><dd className="font-semibold text-white">
                  {result.scheme.percentage === null ? 'Undefined' : `${percent.format(result.scheme.percentage)}%`}
                </dd></div>
                <div><dt className="text-sm text-zinc-400">Scheme profit before GST</dt><dd className="font-semibold text-white">{money(result.scheme.profit)}</dd></div>
                <div><dt className="text-sm text-zinc-400">Adjusted price per paid unit before GST</dt><dd className="font-semibold text-white">{money(result.scheme.price.exclusive)}</dd></div>
                <div><dt className="text-sm text-zinc-400">Adjusted price per paid unit including GST</dt><dd className="font-semibold text-white">{money(result.scheme.price.inclusive)}</dd></div>
              </dl>
              <p className="text-xs text-zinc-400">The estimate excludes GST from profit and counts free units as a cost.</p>
            </div>}
          </>}
        </section>
      </div>
    </div>
  );
}
