import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { isLocalReleaseTest } from '@/lib/firebase/releaseTest';

export function getFirebaseAdmin() {
  const name = 'udyammitra-server';
  const existing = getApps().find((app) => app.name === name);
  if (existing) return existing;

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error('Firebase project ID is missing.');

  const localEmulators = (process.env.NODE_ENV !== 'production' || isLocalReleaseTest())
    && /^demo-/.test(projectId)
    && /^127\.0\.0\.1:\d+$/.test(process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '')
    && /^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? '');
  if ((process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST) && !localEmulators) {
    throw new Error('Firebase emulators require a local demo project.');
  }
  if (localEmulators) return initializeApp({ projectId }, name);

  const secret = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT;
  const credential = secret ? cert(JSON.parse(secret)) : applicationDefault();
  return initializeApp({ projectId, credential }, name);
}
