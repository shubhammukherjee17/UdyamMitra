import type { Firestore, Transaction } from 'firebase-admin/firestore';

// Under contention a transaction may close before its next read. The SDK
// doesn't retry INVALID_ARGUMENT. Use only with durable deduplication.
export async function runIdempotentTransaction<T>(db: Firestore, write: (tx: Transaction) => Promise<T>) {
  try {
    return await db.runTransaction(write);
  } catch (error) {
    if (!error || typeof error !== 'object' ||
        !('code' in error) || error.code !== 3 ||
        !('details' in error) || error.details !== 'Transaction is invalid or closed.') throw error;
    return db.runTransaction(write);
  }
}
