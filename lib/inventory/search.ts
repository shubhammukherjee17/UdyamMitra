import type { Item } from '@/types';
import { itemDisplayName } from '@/lib/inventory/catalog';
import { locationUnits } from '@/lib/inventory/stock';

export const stockViews = {
  all: 'All items', low: 'At or below minimum', empty: 'Out of stock',
  check: 'Review counts', expired: 'Expired batches', service: 'Services',
};
export type StockView = keyof typeof stockViews;
const normalize = (value: string) => value.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');

export function stockIssue(item: Item, godowns: ReadonlyMap<string, string>) {
  const total = item.currentStock ?? item.openingStock ?? 0;
  if (!Number.isFinite(total)) return 'Invalid stock total';
  if (total < 0) return 'Negative stock';
  if (item.type === 'service' && (total || item.stockByGodown?.some(row => row.quantity !== 0))) return 'Service has stock';
  try {
    const locations = locationUnits(item);
    if ((locations.get('') ?? 0) < 0) return 'Godown quantities exceed total stock';
    if (locations.size - 1 !== (item.stockByGodown?.length ?? 0)) return 'Duplicate godown entries';
    for (const [id, units] of locations) {
      if (units < 0) return 'Negative godown stock';
      if (id && units && !godowns.has(id)) return 'Stock in a missing godown';
    }
  } catch { return 'Invalid stock quantity'; }
  return '';
}

export function matchesStock(item: Item, view: StockView, today: string, godowns: ReadonlyMap<string, string>) {
  if (view === 'all') return true;
  if (view === 'check') return !!stockIssue(item, godowns);
  if (view === 'service') return item.type === 'service';
  if (item.type !== 'product') return false;
  const total = item.currentStock ?? item.openingStock ?? 0;
  if (view === 'expired') return !!item.batchExpiry && item.batchExpiry < today;
  if (view === 'empty') return total === 0;
  return item.lowStockAlertLimit >= 0 && total <= item.lowStockAlertLimit;
}

// Fixed-size buckets avoid allocating a separate JS object for every distinct
// substring. Hash collisions only add candidates, which are checked below.
function bucket(text: string, i: number) {
  return ((text.charCodeAt(i) * 257 + text.charCodeAt(i + 1)) * 257 + text.charCodeAt(i + 2)) & 65535;
}

// A Zustand item update replaces the array. Reuse the index when clearing a
// search, and let it be collected with the old workspace snapshot.
const catalogs = new WeakMap<Item[], (query: string) => Item[]>();
export function catalogSearch(items: Item[]) {
  const existing = catalogs.get(items);
  if (existing) return existing;
  const search = buildIndex(items);
  catalogs.set(items, search);
  return search;
}

function buildIndex(items: Item[]) {
  const labels = items.map(item => normalize(itemDisplayName(item) + ' ' + (item.barcode ?? '')));
  if (items.length < 1000) return (query: string) => {
    const words = normalize(query).split(' ');
    return items.filter((_, i) => words.every(word => labels[i].includes(word)));
  };
  const offsets = new Uint32Array(65537);
  const seen = new Uint32Array(65536);
  function visit(emit: (key: number, index: number) => void) {
    seen.fill(0);
    labels.forEach((label, index) => {
      for (let i = 0; i + 2 < label.length; i++) {
        const key = bucket(label, i);
        if (seen[key] === index + 1) continue;
        seen[key] = index + 1;
        emit(key, index);
      }
    });
  }
  visit(key => offsets[key + 1]++);
  for (let i = 1; i < offsets.length; i++) offsets[i] += offsets[i - 1];
  const ids = new Uint32Array(offsets[65536]);
  if (ids.length) {
    const cursor = offsets.slice();
    visit((key, index) => { ids[cursor[key]++] = index; });
  }

  return (query: string) => {
    const term = normalize(query);
    if (!term) return items;
    const words = term.split(' ');
    let start = 0, end = items.length, indexed = false;
    if (ids.length) for (const word of words) {
      for (let i = 0; i + 2 < word.length; i++) {
        const key = bucket(word, i);
        if (offsets[key + 1] - offsets[key] < end - start) {
          start = offsets[key]; end = offsets[key + 1]; indexed = true;
        }
      }
    }
    const rows: Item[] = [];
    for (let n = start; n < end; n++) {
      const index = indexed ? ids[n] : n;
      if (words.every(word => labels[index].includes(word))) rows.push(items[index]);
    }
    return rows;
  };
}
