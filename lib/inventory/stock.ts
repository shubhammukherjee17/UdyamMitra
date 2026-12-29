import type { Item } from '@/types';

export type StockChange = { godownId: string; type: 'add' | 'reduce' | 'set'; quantity: number };
export type ItemDetails = Omit<Item, 'id' | 'openingStock' | 'currentStock' | 'stockByGodown' | 'stockRevision'>;

export type InventoryOperation = { expectedRevision?: number } & (
  | { kind: 'adjust'; itemId: string; change: StockChange; reason: string; notes?: string }
  | { kind: 'edit'; itemId: string; details: ItemDetails; counts: { godownId: string; quantity: number }[] }
  | { kind: 'transfer'; itemId: string; fromGodownId: string; toGodownId: string; quantity: number; reason?: string });

export const stockScale = 1_000_000;

// Stock is stored in base units. Do arithmetic in millionths, matching invoices.
export function stockUnits(value: number) {
  const units = Math.round(value * stockScale);
  const tolerance = Math.max(1e-12, Math.abs(value) * Number.EPSILON * 4);
  if (!Number.isSafeInteger(units) || Math.abs(units / stockScale - value) > tolerance ||
      (units === 0 && value !== 0)) {
    throw new Error('Use a stock quantity with at most six decimal places and within the supported range.');
  }
  return units;
}

export function validateOpeningStock(item: Pick<Item, 'openingStock' | 'type'>) {
  if (item.openingStock < 0 || (item.type === 'service' && item.openingStock !== 0)) {
    throw new Error('Use non-negative opening stock and zero for services.');
  }
  stockUnits(item.openingStock);
}

export function locationUnits(item: Item) {
  const locations = new Map<string, number>();
  let allocated = 0;
  for (const { godownId, quantity } of item.stockByGodown ?? []) {
    if (!godownId || !Number.isFinite(quantity)) throw new Error('This item has invalid godown stock.');
    const units = stockUnits(quantity);
    locations.set(godownId, (locations.get(godownId) ?? 0) + units);
    allocated += units;
    if (!Number.isSafeInteger(allocated)) throw new Error('Invalid godown stock total.');
  }
  locations.set('', stockUnits(item.currentStock ?? item.openingStock ?? 0) - allocated);
  return locations;
}

export function stockAt(item: Item, godownId: string) {
  return (locationUnits(item).get(godownId) ?? 0) / stockScale;
}

export function stockSnapshot(locations: Map<string, number>) {
  let total = 0;
  const stockByGodown: { godownId: string; quantity: number }[] = [];
  for (const [godownId, units] of locations) {
    if (units < 0) throw new Error('Stock allocations are inconsistent. Review the physical count before posting.');
    total += units;
    if (!Number.isSafeInteger(total)) throw new Error('The resulting stock quantity is too large.');
    if (godownId) stockByGodown.push({ godownId, quantity: units / stockScale });
  }
  return { currentStock: total / stockScale, stockByGodown };
}

export function planInventoryOperation(item: Item, operation: InventoryOperation) {
  if (operation.expectedRevision !== undefined && operation.expectedRevision !== (item.stockRevision ?? 0)) {
    throw new Error('Stock changed while you were editing. Refresh and check the count again.');
  }
  const locations = locationUnits(item);
  const adjustments: { godownId: string | null; type: 'add' | 'reduce'; quantity: number }[] = [];
  if (operation.kind === 'edit' && operation.details.type === 'service' &&
      [...locations.values()].some(units => units !== 0)) {
    throw new Error('Clear all stock before converting a product to a service.');
  }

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
    const moved = stockUnits(quantity);
    const remaining = (locations.get(fromGodownId) ?? 0) - moved;
    if (remaining < 0) throw new Error('Not enough stock in the source godown.');
    locations.set(fromGodownId, remaining);
    locations.set(toGodownId, (locations.get(toGodownId) ?? 0) + moved);
  } else {
    const changes: StockChange[] = operation.kind === 'adjust'
      ? [operation.change]
      : operation.counts.map((count) => ({ ...count, type: 'set' }));
    const counted = new Set<string>();
    for (const { godownId, type, quantity } of changes) {
      if (counted.has(godownId)) throw new Error('Count each stock location only once.');
      counted.add(godownId);
      if (!Number.isFinite(quantity) || quantity < 0 || (quantity === 0 && type !== 'set')) {
        throw new Error('Enter a valid stock quantity.');
      }
      const available = locations.get(godownId) ?? 0;
      const units = stockUnits(quantity);
      const remaining = type === 'set' ? units : type === 'add' ? available + units : available - units;
      if (type === 'reduce' && remaining < 0) {
        throw new Error(godownId ? 'Not enough stock in the selected godown.' : 'Not enough stock in the global pool.');
      }
      const delta = remaining - available;
      if (delta === 0) continue;
      locations.set(godownId, remaining);
      adjustments.push({ godownId: godownId || null, type: delta > 0 ? 'add' : 'reduce', quantity: Math.abs(delta) / stockScale });
    }
  }

  return { ...stockSnapshot(locations), adjustments };
}
