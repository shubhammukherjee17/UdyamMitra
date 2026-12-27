import type { App } from 'firebase-admin/app';
import { getStorage } from 'firebase-admin/storage';
import { getFirestore } from 'firebase-admin/firestore';
import { firestoreReceipts } from '@/lib/expenses/firestoreReceipts';
import { isLocalReleaseTest } from '@/lib/firebase/releaseTest';
import { SaleError } from '@/lib/sales/server';

export function receiptBucket(app: App) {
  if (process.env.RECEIPT_BACKEND === 'firestore') return firestoreReceipts(getFirestore(app));
  const projectId = app.options.projectId;
  const storageHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST || process.env.STORAGE_EMULATOR_HOST;
  const emulated = storageHost || process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST;
  if (emulated) {
    const loopback = /^127\.0\.0\.1:\d+$/.test(process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? '') &&
      (!process.env.STORAGE_EMULATOR_HOST || process.env.STORAGE_EMULATOR_HOST === `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}`);
    if (!loopback || !projectId?.startsWith('demo-') ||
      (process.env.NODE_ENV === 'production' && !isLocalReleaseTest()) || process.env.VERCEL) {
      throw new SaleError(503, 'Receipt storage emulation requires a local demo project.');
    }
    return getStorage(app).bucket(`${projectId}.appspot.com`);
  }
  const bucket = (process.env.FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET)?.trim();
  if (!bucket || !/^[a-z0-9][a-z0-9._-]{2,221}$/.test(bucket)) {
    throw new SaleError(503, 'Receipt storage is unavailable. Configure the Firebase Storage bucket and redeploy.');
  }
  return getStorage(app).bucket(bucket);
}

export function receiptStoragePath(businessId: string, expenseId: string, receiptId: string) {
  return `expense-receipts/${businessId}/${expenseId}/${receiptId}`;
}
