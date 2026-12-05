import { doc, type DocumentReference, type Transaction } from 'firebase/firestore';

export async function updateBarcodeClaim(tx: Transaction, business: DocumentReference, itemId: string, previous: string, next: string) {
  if (previous === next) return true;
  const oldRef = previous ? doc(business, 'item_barcodes', previous) : null;
  const newRef = next ? doc(business, 'item_barcodes', next) : null;
  const [oldClaim, newClaim] = await Promise.all([oldRef && tx.get(oldRef), newRef && tx.get(newRef)]);
  if (newClaim?.exists() && newClaim.get('itemId') !== itemId) return false;
  if (oldRef && oldClaim?.get('itemId') === itemId) tx.delete(oldRef);
  if (newRef && !newClaim?.exists()) tx.set(newRef, { itemId });
  return true;
}
