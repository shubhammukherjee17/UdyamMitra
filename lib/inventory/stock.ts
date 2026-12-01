import type { Item } from '@/types';

export type StockChange = { godownId: string; type: 'add' | 'reduce' | 'set'; quantity: number };
export type ItemDetails = Omit<Item, 'id' | 'openingStock' | 'currentStock' | 'stockByGodown' | 'stockRevision'>;

export type InventoryOperation =
  | { kind: 'adjust'; itemId: string; change: StockChange; reason: string; notes?: string }
  | { kind: 'edit'; itemId: string; details: ItemDetails; counts: { godownId: string; quantity: number }[] }
  | { kind: 'transfer'; itemId: string; fromGodownId: string; toGodownId: string; quantity: number; reason?: string };

function difference(left: number, right: number) {
  const delta = left - right;
  if (!Number.isFinite(delta)) return delta;
  const tolerance = 4 * Number.EPSILON * Math.max(Math.abs(left), Math.abs(right));
  return Math.abs(delta) <= tolerance ? 0 : delta;
}

function stockLocations(item: Item) {
  const locations = new Map<string, number>();
  let allocated = 0;
  for (const { godownId, quantity } of item.stockByGodown ?? []) {
    if (!godownId || !Number.isFinite(quantity)) throw new Error('This item has invalid godown stock.');
    locations.set(godownId, (locations.get(godownId) ?? 0) + quantity);
    allocated += quantity;
  }
  const total = item.currentStock ?? item.openingStock ?? 0;
  if (!Number.isFinite(total) || !Number.isFinite(allocated)) throw new Error('This item has an invalid stock total.');
  locations.set('', difference(total, allocated));
  return locations;
}

export function stockAt(item: Item, godownId: string) {
  return stockLocations(item).get(godownId) ?? 0;
}

export function planInventoryOperation(item: Item, operation: InventoryOperation) {
  const oldTotal = item.currentStock ?? item.openingStock ?? 0;
  const locations = stockLocations(item);
  const adjustments: { godownId: string | null; type: 'add' | 'reduce'; quantity: number }[] = [];
  let netChange = 0;

  const itemType = operation.kind === 'edit' ? operation.details.type : item.type;
  if (itemType === 'service' && (operation.kind !== 'edit' || operation.counts.length > 0)) {
    throw new Error('Stock can only be moved for products.');
  }

  if (operation.kind === 'transfer') {
    const { fromGodownId, toGodownId, quantity } = operation;
    if (!fromGodownId || !toGodownId || fromGodownId === toGodownId) {
      throw new Error('Choose two different godowns.');
    }
    if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Enter a positive quantity.');
    const remaining = difference(locations.get(fromGodownId) ?? 0, quantity);
    if (remaining < 0) throw new Error('Not enough stock in the source godown.');
    locations.set(fromGodownId, remaining);
    locations.set(toGodownId, (locations.get(toGodownId) ?? 0) + quantity);
  } else {
    const changes: StockChange[] = operation.kind === 'adjust'
      ? [operation.change]
      : operation.counts.map((count) => ({ ...count, type: 'set' }));
    for (const { godownId, type, quantity } of changes) {
      if (!Number.isFinite(quantity) || quantity < 0 || (quantity === 0 && type !== 'set')) {
        throw new Error('Enter a valid stock quantity.');
      }
      const available = locations.get(godownId) ?? 0;
      const remaining = type === 'set' ? quantity : type === 'add'
        ? available + quantity
        : difference(available, quantity);
      if (type === 'reduce' && remaining < 0) {
        throw new Error(godownId ? 'Not enough stock in the selected godown.' : 'Not enough stock in the global pool.');
      }
      const delta = difference(remaining, available);
      if (delta === 0) continue;
      locations.set(godownId, remaining);
      netChange += delta;
      adjustments.push({ godownId: godownId || null, type: delta > 0 ? 'add' : 'reduce', quantity: Math.abs(delta) });
    }
  }

  const currentStock = difference(oldTotal, -netChange);
  if (currentStock < 0 && netChange < 0) throw new Error('Not enough total stock for this adjustment.');
  if (!Number.isFinite(currentStock) || [...locations.values()].some((value) => !Number.isFinite(value))) {
    throw new Error('The resulting stock quantity is too large.');
  }
  const stockByGodown = Array.from(locations, ([godownId, quantity]) => ({ godownId, quantity }))
    .filter(({ godownId }) => godownId !== '');
  return { currentStock, stockByGodown, adjustments };
}
