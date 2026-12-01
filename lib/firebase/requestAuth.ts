import type { App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const invalidTokenCodes = new Set([
  'auth/argument-error', 'auth/invalid-argument', 'auth/invalid-id-token', 'auth/id-token-expired',
  'auth/id-token-revoked', 'auth/user-disabled', 'auth/user-not-found',
]);

export function readBearerToken(request: Request) {
  return request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
}

export async function verifyRequestToken(app: App, token: string) {
  try {
    return await getAuth(app).verifyIdToken(token, true);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code && invalidTokenCodes.has(code)) return null;
    throw error;
  }
}
