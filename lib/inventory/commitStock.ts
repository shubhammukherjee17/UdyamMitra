import { doc, runTransaction, type Firestore } from 'firebase/firestore';
import type { Item, StockTransfer } from '@/types';
import { planInventoryOperation, type InventoryOperation, type ItemDetails } from '@/lib/inventory/stock';
import { itemCatalogFields, itemDisplayName } from '@/lib/inventory/catalog';
import { updateBarcodeClaim } from '@/lib/inventory/barcodes';

export interface StockCommit {
  item: Item;
  previousStock: number;
  applied: boolean;
  transfer?: StockTransfer;
}

export async function commitStock(
  db: Firestore,
  businessId: string,
  operationId: string,
  operation: InventoryOperation,
): Promise<StockCommit> {
  if (!operation.itemId || operation.itemId.includes('/') || !/^[A-Za-z0-9_-]{1,128}$/.test(operationId)) {
    throw new Error('Invalid stock request.');
  }
  const scope = doc(db, 'businesses', businessId);
  const itemRef = doc(scope, 'items', operation.itemId);
  const receipt = doc(scope, 'stock_operations', operationId);
  const locations = operation.kind === 'transfer' ? [operation.fromGodownId, operation.toGodownId]
    : operation.kind === 'adjust' ? [operation.change.godownId]
      : operation.counts.map(({ godownId }) => godownId);
  if (locations.some((id) => id.includes('/'))) throw new Error('Invalid godown.');
  const date = new Date().toISOString();
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(operation)));
  const signature = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');

  return runTransaction(db, async (transaction) => {
    const [savedReceipt, snapshot] = await Promise.all([transaction.get(receipt), transaction.get(itemRef)]);
    if (!snapshot.exists()) throw new Error('Item not found.');
    const item = { ...snapshot.data(), id: snapshot.id } as Item;
    const previousStock = item.currentStock ?? item.openingStock ?? 0;
    if (savedReceipt.exists()) {
      if (savedReceipt.get('signature') !== signature) throw new Error('This stock request was already used for different changes.');
      const transfer = operation.kind === 'transfer'
        ? { id: operationId, ...savedReceipt.get('transfer') } as StockTransfer
        : undefined;
      return { item, previousStock, applied: false, transfer };
    }

    const { currentStock, stockByGodown, adjustments } = planInventoryOperation(item, operation);
    const namedGodowns = [...new Set(locations.filter(Boolean))];
    for (const godown of await Promise.all(namedGodowns.map((id) => transaction.get(doc(scope, 'godowns', id))))) {
      if (!godown.exists()) throw new Error('A selected godown is no longer available.');
    }

    const details: Partial<ItemDetails> = operation.kind === 'edit' ? {
      ...operation.details, ...itemCatalogFields({ ...item, ...operation.details }),
    } : {};
    if (operation.kind === 'edit' && !await updateBarcodeClaim(
      transaction, scope, item.id, item.barcode ?? '', details.barcode ?? '',
    )) throw new Error('This barcode already belongs to another item.');
    const hasChanges = operation.kind !== 'adjust' || adjustments.length > 0;
    const updates = { ...details, currentStock, stockByGodown, stockRevision: (item.stockRevision ?? 0) + 1 };
    if (hasChanges) transaction.update(itemRef, updates);
    if (operation.kind === 'transfer') {
      const transfer = {
        date, itemId: item.id, itemName: itemDisplayName(item),
        fromGodownId: operation.fromGodownId, toGodownId: operation.toGodownId,
        quantity: operation.quantity, reason: operation.reason ?? '',
      };
      transaction.set(doc(scope, 'stock_transfers', operationId), transfer);
      transaction.set(receipt, { signature, itemId: item.id, kind: operation.kind, date, transfer });
      return { item: { ...item, ...updates }, previousStock, applied: true, transfer: { id: operationId, ...transfer } };
    }

    for (const [index, adjustment] of adjustments.entries()) {
      transaction.set(doc(scope, 'stock_adjustments', `${operationId}_${index}`), {
        ...adjustment, date, itemId: item.id, itemName: itemDisplayName({ ...item, ...details }),
        reason: operation.kind === 'adjust' ? operation.reason : 'Direct Edit (Item Details)',
        notes: operation.kind === 'adjust' ? operation.notes ?? '' : 'Stock updated via Edit Item page',
      });
    }
    transaction.set(receipt, { signature, itemId: item.id, kind: operation.kind, date });
    return { item: hasChanges ? { ...item, ...updates } : item, previousStock, applied: hasChanges };
  });
}
