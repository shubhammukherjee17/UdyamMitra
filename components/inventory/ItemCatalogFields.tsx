import type { UseFormRegister } from 'react-hook-form';
import type { Item } from '@/types';

type Form = Omit<Item, 'id' | 'currentStock'>;
const field = 'rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-white [color-scheme:dark]';

export function ItemCatalogFields({ register, product }: { register: UseFormRegister<Form>; product: boolean }) {
  return <section className="space-y-4 rounded-2xl border border-white/10 bg-[#141414] p-5">
    <h2 className="font-semibold text-white">Catalog details</h2>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="grid gap-1 text-sm text-zinc-300">Barcode<input className={field} maxLength={64} {...register('barcode')} /></label>
      <label className="grid gap-1 text-sm text-zinc-300">Variant<input className={field} maxLength={80} placeholder="Size, color, or model" {...register('variant')} /></label>
      {product && <>
        <label className="grid gap-1 text-sm text-zinc-300">Batch number<input className={field} maxLength={64} {...register('batchNumber')} /></label>
        <label className="grid gap-1 text-sm text-zinc-300">Batch expiry<input className={field} type="date" {...register('batchExpiry')} /></label>
        <label className="grid gap-1 text-sm text-zinc-300">Alternate unit<input className={field} maxLength={16} placeholder="BOX" {...register('alternateUnit')} /></label>
        <label className="grid gap-1 text-sm text-zinc-300">Base units per alternate
          <input className={field} type="number" min="0" max="1000000" step="0.000001"
            {...register('unitsPerAlternate', { setValueAs: value => value === '' ? 0 : Number(value) })} />
        </label>
      </>}
    </div>
    {product && <p className="text-sm text-zinc-400">Each variant or batch is kept as its own inventory item. Stock and prices use the base unit.</p>}
  </section>;
}
