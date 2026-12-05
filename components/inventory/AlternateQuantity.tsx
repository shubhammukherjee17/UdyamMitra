'use client';

import { useState } from 'react';
import { convertStockQuantity } from '@/lib/inventory/catalog';
import type { Item } from '@/types';

export function AlternateQuantity({ item, onUse }: { item: Item; onUse: (quantity: number) => void }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const factor = item.unitsPerAlternate;
  if (!item.alternateUnit || !factor) return null;

  const convert = () => {
    setError('');
    setNote('');
    try {
      const quantity = convertStockQuantity(Number(value), factor);
      onUse(quantity);
      setNote(`${quantity} ${item.unit} applied`);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Enter a valid alternate quantity.');
    }
  };

  return <details className="mt-2 min-w-32 text-xs text-zinc-300">
    <summary className="cursor-pointer text-emerald-300">Convert {item.alternateUnit}</summary>
    <div className="space-y-1 pt-2">
      <label className="grid gap-1">{item.alternateUnit} quantity
        <input type="number" min="0.000001" step="0.000001" value={value} className="w-full rounded border border-white/10 bg-zinc-900 px-2 py-1"
          onChange={event => { setValue(event.target.value); setError(''); setNote(''); }}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); convert(); } }} />
      </label>
      <button type="button" className="rounded border border-white/15 px-2 py-1" onClick={convert}>Use base quantity</button>
      {error && <p role="alert" className="text-red-300">{error}</p>}
      {note && <p role="status">{note}</p>}
    </div>
  </details>;
}
