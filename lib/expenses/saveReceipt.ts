import { createHash, randomUUID } from 'node:crypto';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { publicReceipt, type ExpenseReceipt, type ReceiptTarget } from '@/lib/expenses/receipt';
import { receiptStoragePath, type receiptBucket } from '@/lib/expenses/receiptStorage';
import { requireLedgerAccess, SaleError } from '@/lib/sales/server';

type Bucket = ReturnType<typeof receiptBucket>;
type StoredReceipt = ExpenseReceipt & { sha256: string; uploadBy?: string; lease?: string; leaseUntil?: number };
type UploadMetadata = Pick<ExpenseReceipt, 'name' | 'contentType' | 'size'>;
const uploadLeaseMs = 90_000;
const storageCode = (error: unknown) => typeof error === 'object' && error !== null && 'code' in error ? Number(error.code) : undefined;

function expenseReferences(db: Firestore, target: ReceiptTarget) {
  const business = db.collection('businesses').doc(target.businessId);
  return { business, expense: business.collection('expenses').doc(target.expenseId) };
}

export async function uploadExpenseReceipt(
  db: Firestore, bucket: Bucket, uid: string, target: ReceiptTarget, metadata: UploadMetadata, bytes: Uint8Array,
) {
  const { business, expense } = expenseReferences(db, target);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const lease = randomUUID();
  const proposed: StoredReceipt = {
    ...metadata, id: randomUUID(), sha256, state: 'pending', uploadBy: uid, lease, leaseUntil: Date.now() + uploadLeaseMs,
  };
  const reserved = await db.runTransaction(async tx => {
    await requireLedgerAccess(tx, business, uid, 'expenses', 'edit');
    const snapshot = await tx.get(expense);
    if (!snapshot.exists) throw new SaleError(404, 'Expense not found.');
    const existing = snapshot.get('receiptAttachment') as StoredReceipt | undefined;
    if (existing?.state === 'deleting') throw new SaleError(409, 'Finish removing the previous attachment first.');
    if (existing && (existing.sha256 !== sha256 || existing.name !== metadata.name)) {
      throw new SaleError(409, 'Remove the existing receipt before attaching a different file.');
    }
    if (existing?.state === 'ready') return existing;
    if (existing?.leaseUntil && existing.leaseUntil > Date.now()) throw new SaleError(409, 'A receipt upload is still in progress. Try again shortly.');
    const pending = { ...proposed, id: existing?.id ?? proposed.id };
    tx.update(expense, { receiptAttachment: pending });
    return pending;
  });
  if (reserved.state === 'ready') return publicReceipt(reserved);

  const file = bucket.file(receiptStoragePath(target.businessId, expense.id, reserved.id));
  try {
    try {
      await file.save(Buffer.from(bytes), {
        resumable: false,
        preconditionOpts: { ifGenerationMatch: 0 },
        metadata: { contentType: metadata.contentType, cacheControl: 'private, no-store', metadata: { sha256 } },
      });
    } catch (error) {
      if (storageCode(error) !== 412) throw error;
      const [saved] = await file.getMetadata();
      if (saved.metadata?.sha256 !== sha256 || Number(saved.size) !== metadata.size || saved.contentType !== metadata.contentType) {
        throw new SaleError(409, 'The previous upload could not be verified. Remove the attachment and try again.');
      }
    }
    return await db.runTransaction(async tx => {
      await requireLedgerAccess(tx, business, uid, 'expenses', 'edit');
      const snapshot = await tx.get(expense);
      const attachment = snapshot.get('receiptAttachment') as StoredReceipt | undefined;
      if (!attachment || attachment.id !== reserved.id || attachment.state !== 'pending' || attachment.lease !== lease) {
        throw new SaleError(409, 'This receipt changed. Reload the expense and try again.');
      }
      const ready = { ...publicReceipt(attachment), state: 'ready' as const };
      tx.update(expense, { receiptAttachment: { ...ready, sha256, uploadBy: uid } });
      return ready;
    });
  } catch (error) {
    await db.runTransaction(async tx => {
      const snapshot = await tx.get(expense);
      const attachment = snapshot.get('receiptAttachment') as StoredReceipt | undefined;
      if (attachment?.state === 'pending' && attachment.lease === lease) {
        tx.update(expense, { 'receiptAttachment.lease': FieldValue.delete(), 'receiptAttachment.leaseUntil': FieldValue.delete() });
      }
    }).catch(() => { /* The expiring lease allows recovery if Firestore is unavailable. */ });
    throw error;
  }
}

export async function downloadExpenseReceipt(db: Firestore, bucket: Bucket, uid: string, target: ReceiptTarget) {
  const { business, expense } = expenseReferences(db, target);
  const attachment = await db.runTransaction(async tx => {
    await requireLedgerAccess(tx, business, uid, 'expenses', 'view');
    return (await tx.get(expense)).get('receiptAttachment') as StoredReceipt | undefined;
  });
  if (!attachment || attachment.state !== 'ready' || attachment.id !== target.receiptId) throw new SaleError(404, 'Receipt not found.');
  try {
    const file = bucket.file(receiptStoragePath(target.businessId, expense.id, attachment.id));
    const [bytes] = await file.download();
    if (bytes.length !== attachment.size || createHash('sha256').update(bytes).digest('hex') !== attachment.sha256) {
      throw new SaleError(409, 'The receipt could not be verified.');
    }
    return { attachment, bytes };
  } catch (error) {
    if (storageCode(error) === 404) throw new SaleError(404, 'Receipt file not found.');
    throw error;
  }
}

export async function removeExpenseReceipt(db: Firestore, bucket: Bucket, uid: string, target: ReceiptTarget) {
  const { business, expense } = expenseReferences(db, target);
  const attachment = await db.runTransaction(async tx => {
    await requireLedgerAccess(tx, business, uid, 'expenses', 'edit');
    const snapshot = await tx.get(expense);
    const stored = snapshot.get('receiptAttachment') as StoredReceipt | undefined;
    if (!stored) return null;
    if (stored.id !== target.receiptId) throw new SaleError(409, 'This receipt changed. Reload the expense before removing it.');
    if (stored.state === 'pending' && stored.leaseUntil && stored.leaseUntil > Date.now()) {
      throw new SaleError(409, 'The receipt upload is still in progress. Try again shortly.');
    }
    if (stored.state !== 'deleting') tx.update(expense, { 'receiptAttachment.state': 'deleting' });
    return stored;
  });
  if (!attachment) return;
  await bucket.file(receiptStoragePath(target.businessId, expense.id, attachment.id)).delete({ ignoreNotFound: true });
  await db.runTransaction(async tx => {
    const snapshot = await tx.get(expense);
    const stored = snapshot.get('receiptAttachment') as StoredReceipt | undefined;
    if (stored?.id === attachment.id && stored.state === 'deleting') tx.update(expense, { receiptAttachment: FieldValue.delete() });
  });
}
