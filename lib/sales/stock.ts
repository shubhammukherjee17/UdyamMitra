import type { Item } from '@/types';
import type { DocumentReference, Transaction } from 'firebase-admin/firestore';
import { locationUnits, stockScale, stockSnapshot } from '@/lib/inventory/stock';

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
  const allocations = allocated.map(entry => ({ ...entry }));
  const current = allocated.reduce((sum, entry) => sum + entry.quantity, 0);
  if (!Number.isSafeInteger(target) || target < 0 || !Number.isSafeInteger(current) ||
      allocated.some(entry => !Number.isSafeInteger(entry.quantity) || entry.quantity <= 0)) {
    throw new Error('Invoice stock allocations are invalid.');
  }
  let delta = target - current;
  const moves: { godownId: string | null; quantity: number; type: 'add' | 'reduce' }[] = [];
  if (!delta) return { item, allocations, moves };
  if (item.type !== 'product') throw new Error('Stock can only be moved for products.');

  const locations = locationUnits(item);
  const active = new Set(godowns);
  if (delta > 0) {
    // Consume the unallocated pool first, then only the active locations in document order.
    for (const id of ['', ...active]) {
      const available = locations.get(id) ?? 0;
      const taken = Math.min(delta, available);
      if (taken <= 0) continue;
      locations.set(id, available - taken);
      moves.push({ godownId: id || null, quantity: taken / stockScale, type: 'reduce' });
      allocations.push({ godownId: id, quantity: taken });
      delta -= taken;
      if (!delta) break;
    }
    if (delta) throw new Error(`Not enough available stock for ${item.name}.`);
  }

  while (delta < 0) {
    const last = allocations.at(-1);
    if (!last) throw new Error('Invoice stock allocations are incomplete.');
    const returned = Math.min(-delta, last.quantity);
    const id = active.has(last.godownId) ? last.godownId : '';
    locations.set(id, (locations.get(id) ?? 0) + returned);
    moves.push({ godownId: id || null, quantity: returned / stockScale, type: 'add' });
    last.quantity -= returned;
    delta += returned;
    if (last.quantity === 0) allocations.pop();
  }
  return { item: { ...item, ...stockSnapshot(locations) }, allocations, moves };
}
