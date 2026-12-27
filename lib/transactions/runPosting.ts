import type { Firestore, Transaction } from 'firebase-admin/firestore';

// Firestore retries ABORTED internally. A competing write can instead close
// a transaction during a read (code 3). Only replay this specific failure,
// once, with fresh reads. Callbacks must keep all effects inside the transaction.
export async function runPosting<T>(db: Firestore, write: (tx: Transaction) => Promise<T>) {
  try {
    return await db.runTransaction(write);
  } catch (error) {
    const failure = error as { code?: number; details?: string };
    if (failure?.code !== 3 || failure.details !== 'Transaction is invalid or closed.') throw error;
    return db.runTransaction(write);
  }
}
