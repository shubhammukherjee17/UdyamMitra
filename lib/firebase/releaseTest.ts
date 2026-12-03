export const releaseTestProject = 'demo-udyammitra-release';
export const releaseTestRequested = process.env.NEXT_PUBLIC_RELEASE_TEST === '1';

export function isLocalReleaseTest() {
  return releaseTestRequested
    && !process.env.VERCEL
    && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID === releaseTestProject
    && process.env.FIREBASE_PROJECT_ID === releaseTestProject
    && process.env.FIREBASE_AUTH_EMULATOR_HOST === '127.0.0.1:9099'
    && process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080';
}
