import { applicationDefault, cert, getApps, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { isLocalReleaseTest } from '@/lib/firebase/releaseTest';

export class FirebaseAdminConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FirebaseAdminConfigError';
  }
}

function cleanEnv(value: string | undefined) {
  const trimmed = value?.trim();
  if (!trimmed) return '';
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

type RawServiceAccount = ServiceAccount & {
  project_id?: string;
  client_email?: string;
  private_key?: string;
};

export function parseServiceAccountSecret(raw: string): ServiceAccount & { project_id?: string } {
  const trimmed = raw.trim();
  const candidates = [trimmed];
  const unquoted = cleanEnv(trimmed);
  if (unquoted && unquoted !== trimmed) candidates.push(unquoted);
  if (!unquoted.startsWith('{')) {
    try {
      candidates.push(Buffer.from(unquoted, 'base64').toString('utf8').trim());
    } catch {
      // Ignore invalid base64; JSON parsing below will throw a clear config error.
    }
  }

  for (const candidate of candidates) {
    if (!candidate.startsWith('{')) continue;
    try {
      const parsed = JSON.parse(candidate) as RawServiceAccount;
      if (!parsed || typeof parsed !== 'object') continue;
      const projectId = parsed.projectId ?? parsed.project_id;
      const clientEmail = parsed.clientEmail ?? parsed.client_email;
      const privateKeyRaw = parsed.privateKey ?? parsed.private_key;
      const privateKey = typeof privateKeyRaw === 'string' ? privateKeyRaw.replace(/\\n/g, '\n') : '';
      if (typeof clientEmail !== 'string' || !clientEmail.trim() || !privateKey.includes('PRIVATE KEY')) {
        throw new FirebaseAdminConfigError(
          'FIREBASE_ADMIN_SERVICE_ACCOUNT is missing client_email or a valid private_key.',
        );
      }
      return {
        ...parsed,
        projectId: typeof projectId === 'string' ? projectId.trim() : undefined,
        project_id: typeof projectId === 'string' ? projectId.trim() : undefined,
        clientEmail: clientEmail.trim(),
        privateKey,
      };
    } catch (error) {
      if (error instanceof FirebaseAdminConfigError) throw error;
    }
  }

  throw new FirebaseAdminConfigError(
    'FIREBASE_ADMIN_SERVICE_ACCOUNT is not valid JSON or base64-encoded service account JSON.',
  );
}

function resolveServiceAccount(): (ServiceAccount & { project_id?: string }) | null {
  const secret = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT?.trim();
  if (secret) return parseServiceAccountSecret(secret);

  const clientEmail = cleanEnv(process.env.FIREBASE_CLIENT_EMAIL);
  const privateKey = cleanEnv(process.env.FIREBASE_PRIVATE_KEY).replace(/\\n/g, '\n');
  if (clientEmail || privateKey) {
    if (!clientEmail || !privateKey.includes('PRIVATE KEY')) {
      throw new FirebaseAdminConfigError(
        'FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY must both be valid when used instead of FIREBASE_ADMIN_SERVICE_ACCOUNT.',
      );
    }
    const projectId = cleanEnv(process.env.FIREBASE_PROJECT_ID) || cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
    return { projectId: projectId || undefined, project_id: projectId || undefined, clientEmail, privateKey };
  }

  return null;
}

export function isFirebaseCredentialError(error: unknown): boolean {
  if (error instanceof FirebaseAdminConfigError) return true;
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  if (code === 'app/invalid-credential' || code === 'auth/invalid-credential') return true;
  const message = (error as { message?: unknown }).message;
  return typeof message === 'string' && /Could not load the default credentials|Could not refresh access token|Failed to parse private key/i.test(message);
}

export function getFirebaseAdmin() {
  const name = 'udyammitra-server';
  const existing = getApps().find((app) => app.name === name);
  if (existing) return existing;

  const envProjectId = cleanEnv(process.env.FIREBASE_PROJECT_ID) || cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
  const isEmulatorEnv = Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST);
  const localEmulators = (process.env.NODE_ENV !== 'production' || isLocalReleaseTest())
    && /^demo-/.test(envProjectId)
    && /^127\.0\.0\.1:\d+$/.test(process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '')
    && /^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? '');
  if (isEmulatorEnv && !localEmulators) {
    throw new Error('Firebase emulators require a local demo project.');
  }
  if (localEmulators) return initializeApp({ projectId: envProjectId }, name);

  const serviceAccount = resolveServiceAccount();
  const projectId = envProjectId || serviceAccount?.project_id || '';
  if (!projectId) throw new FirebaseAdminConfigError('Firebase project ID is missing.');

  if (!serviceAccount && process.env.VERCEL && !cleanEnv(process.env.GOOGLE_APPLICATION_CREDENTIALS)) {
    throw new FirebaseAdminConfigError(
      'Server Firebase Admin credentials are missing. Configure FIREBASE_ADMIN_SERVICE_ACCOUNT in your Vercel environment variables and redeploy.',
    );
  }

  const credential = serviceAccount ? cert(serviceAccount) : applicationDefault();
  return initializeApp({ projectId, credential }, name);
}
