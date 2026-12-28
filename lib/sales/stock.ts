import type { Item } from '@/types';
import type { DocumentReference, Transaction } from 'firebase-admin/firestore';
import { planInventoryOperation, stockAt } from '@/lib/inventory/stock';

export type Allocation = { godownId: string; quantity: number };

// Preserve the previous document-ID allocation order without scanning unrelated warehouses.
export async function activeGodowns(tx: Transaction, business: DocumentReference, ids: string[]) {
  const candidates = [...new Set(ids.filter(id => id && !id.includes('/') && id !== '.' && id !== '..'))];
  const folder = business.collection('godowns');
  const active: string[] = [];
  for (let i = 0; i < candidates.length; i += 100) {
    const docs = await tx.getAll(...candidates.slice(i, i + 100).map(id => folder.doc(id)), { fieldMask: ['name'] });
    for (const doc of docs) if (doc.exists) active.push(doc.id);
  }
  return active.sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
}

export function planSaleStock(item: Item, allocated: Allocation[], target: number, godowns: string[]) {
  const allocations = allocated.map((entry) => ({ ...entry }));
  const current = allocated.reduce((sum, entry) => sum + entry.quantity, 0);
  let delta = target - current;
  const moves: { godownId: string | null; quantity: number; type: 'add' | 'reduce' }[] = [];
  const apply = (godownId: string, units: number, type: 'add' | 'reduce') => {
    const result = planInventoryOperation(item, {
      kind: 'adjust', itemId: item.id, change: { godownId, quantity: units / 1_000_000, type },
      reason: 'Sale Invoice',
    });
    item = { ...item, currentStock: result.currentStock, stockByGodown: result.stockByGodown };
    moves.push(...result.adjustments);
  };

  if (delta > 0) {
    const availableUnits = (stock: number) => Math.max(0, Math.floor(stock * 1_000_000 + 1e-6));
    const locations = ['', ...godowns.filter((id) => (item.stockByGodown ?? []).some((entry) => entry.godownId === id))];
    if (availableUnits(item.currentStock ?? item.openingStock ?? 0) < delta ||
      locations.reduce((sum, id) => sum + availableUnits(stockAt(item, id)), 0) < delta) {
      throw new Error(`Not enough available stock for ${item.name}.`);
    }
    for (const id of locations) {
      const taken = Math.min(delta, availableUnits(stockAt(item, id)));
      if (taken > 0) {
        apply(id, taken, 'reduce');
        allocations.push({ godownId: id, quantity: taken });
        delta -= taken;
      }
      if (delta === 0) break;
    }
  }

  while (delta < 0) {
    const last = allocations.at(-1);
    if (!last) throw new Error('Invoice stock allocations are incomplete.');
    const returned = Math.min(-delta, last.quantity);
    apply(godowns.includes(last.godownId) ? last.godownId : '', returned, 'add');
    last.quantity -= returned;
    delta += returned;
    if (last.quantity === 0) allocations.pop();
  }
  return { item, allocations, moves };
}
