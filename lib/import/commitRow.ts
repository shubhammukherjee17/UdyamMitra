import { doc, runTransaction, type Firestore } from 'firebase/firestore';
import type { Item, Party } from '@/types';
import { contactKeys, itemKeys } from '@/lib/import/identity';
import { updateBarcodeClaim } from '@/lib/inventory/barcodes';

type ImportedRow =
  | { kind: 'items'; row: Omit<Item, 'id'> }
  | { kind: 'parties'; row: Omit<Party, 'id'> };

async function digest(value: string) {
  const result = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(result), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function commitImportRow(db: Firestore, businessId: string, token: string, input: ImportedRow, existing: (Item | Party)[], isCurrent: () => boolean) {
  const { kind, row } = input;
  const recordId = `import-${token}`;
  const record = doc(db, 'businesses', businessId, kind, recordId);
  const scope = kind === 'items' ? 'item_import_keys' : 'contact_import_keys';
  const keysFor = (value: Pick<Party, 'name' | 'phone'> | Pick<Item, 'name' | 'type'>) =>
    kind === 'items' ? itemKeys(value as Item) : contactKeys(value as Party);
  const keys = keysFor(row);
  const claims = await Promise.all(keys.map(async key => doc(db, 'businesses', businessId, scope, await digest(key))));
  const known = existing.some(candidate => candidate.id !== recordId && keysFor(candidate).some(key => keys.includes(key)));
  return runTransaction(db, async tx => {
    if (!isCurrent()) return 'cancelled';
    const saved = await tx.get(record);
    if (saved.exists()) return 'saved';
    if (known) return 'duplicate';
    const snapshots = await Promise.all(claims.map(ref => tx.get(ref)));
    const candidates = await Promise.all(snapshots.map(snapshot => {
      const id = snapshot.data()?.recordId;
      return typeof id === 'string' ? tx.get(doc(db, 'businesses', businessId, kind, id)) : null;
    }));
    if (candidates.some((candidate, index) => candidate?.exists() && keysFor(candidate.data() as Item | Party).includes(keys[index]))) {
      return 'duplicate';
    }
    if (!isCurrent()) return 'cancelled';
    if (input.kind === 'items' && input.row.barcode && !await updateBarcodeClaim(
      tx, doc(db, 'businesses', businessId), recordId, '', input.row.barcode,
    )) return 'duplicate';
    tx.set(record, row);
    for (const claim of claims) tx.set(claim, { recordId });
    return 'saved';
  });
}
