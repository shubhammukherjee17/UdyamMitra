import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { registerHooks } from 'node:module';
import { after, test } from 'node:test';
import { deleteApp, getApps } from 'firebase-admin/app';

const resolver = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(
      specifier.startsWith('@/') ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier,
      context,
    );
  },
});

const {
  FirebaseAdminConfigError,
  getFirebaseAdmin,
  isFirebaseCredentialError,
  parseServiceAccountSecret,
} = await import('../lib/firebase/admin.ts');
const { FIREBASE_ADMIN_MISSING_MESSAGE, SaleError, saleErrorResponse } = await import('../lib/sales/server.ts');

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const sampleServiceAccount = {
  type: 'service_account',
  project_id: 'vypaar-business',
  private_key_id: 'key-1',
  private_key: pem.replace(/\n/g, '\\n'),
  client_email: 'firebase-adminsdk@vypaar-business.iam.gserviceaccount.com',
  client_id: '123456',
};

const envKeys = [
  'FIREBASE_PROJECT_ID',
  'NEXT_PUBLIC_FIREBASE_PROJECT_ID',
  'FIREBASE_ADMIN_SERVICE_ACCOUNT',
  'FIREBASE_CLIENT_EMAIL',
  'FIREBASE_PRIVATE_KEY',
  'GOOGLE_APPLICATION_CREDENTIALS',
  'VERCEL',
];

function snapshotEnv() {
  return Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
}

function restoreEnv(saved) {
  for (const key of envKeys) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
}

async function cleanupServerApp() {
  const existing = getApps().find((app) => app.name === 'udyammitra-server');
  if (existing) await deleteApp(existing);
}

after(async () => {
  await cleanupServerApp();
  resolver.deregister();
});

test('parseServiceAccountSecret accepts JSON, quoted JSON, and base64 JSON with escaped newlines', () => {
  const json = JSON.stringify(sampleServiceAccount);
  const base64 = Buffer.from(json, 'utf8').toString('base64');

  for (const candidate of [json, `'${json}'`, `"${json}"`, base64]) {
    const parsed = parseServiceAccountSecret(candidate);
    assert.equal(parsed.projectId, 'vypaar-business');
    assert.equal(parsed.clientEmail, sampleServiceAccount.client_email);
    assert.equal(parsed.privateKey, pem);
  }

  assert.throws(() => parseServiceAccountSecret('not-json'), FirebaseAdminConfigError);
  assert.throws(() => parseServiceAccountSecret(JSON.stringify({ project_id: 'x' })), FirebaseAdminConfigError);
});

test('getFirebaseAdmin fails fast on Vercel without credentials and accepts separate client email/key env vars', async () => {
  const saved = snapshotEnv();
  try {
    await cleanupServerApp();
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = '"vypaar-business"';
    delete process.env.FIREBASE_PROJECT_ID;
    delete process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT;
    delete process.env.FIREBASE_CLIENT_EMAIL;
    delete process.env.FIREBASE_PRIVATE_KEY;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
    process.env.VERCEL = '1';

    assert.throws(() => getFirebaseAdmin(), FirebaseAdminConfigError);

    process.env.FIREBASE_CLIENT_EMAIL = sampleServiceAccount.client_email;
    process.env.FIREBASE_PRIVATE_KEY = pem.replace(/\n/g, '\\n');
    const app = getFirebaseAdmin();
    assert.equal(app.options.projectId, 'vypaar-business');
  } finally {
    await cleanupServerApp();
    restoreEnv(saved);
  }
});

test('saleErrorResponse keeps credential details private while preserving SaleError and fallback 503', async () => {
  const saleResp = saleErrorResponse(new SaleError(409, 'Not enough stock.'), 'label', 'Fallback');
  assert.equal(saleResp.status, 409);
  assert.deepEqual(await saleResp.json(), { error: 'Not enough stock.' });

  const adcError = new Error('Could not load the default credentials.');
  assert.equal(isFirebaseCredentialError(adcError), true);
  const origConsoleError = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args.map(String).join(' '));
  try {
    const credResp = saleErrorResponse(adcError, 'label', 'Could not save the invoice. Try again.');
    assert.equal(credResp.status, 503);
    assert.deepEqual(await credResp.json(), { error: FIREBASE_ADMIN_MISSING_MESSAGE });

    const configResp = saleErrorResponse(new FirebaseAdminConfigError('Missing key'), 'label', 'Fallback');
    assert.equal(configResp.status, 503);
    assert.deepEqual(await configResp.json(), { error: FIREBASE_ADMIN_MISSING_MESSAGE });

    const genericResp = saleErrorResponse(new Error('Document already exists'), 'label', 'Could not save the invoice. Try again.');
    assert.doesNotMatch(logged.join(' '), /Missing key|default credentials|Document already exists/);
    assert.doesNotMatch(FIREBASE_ADMIN_MISSING_MESSAGE, /firebase|service_account/i);
    assert.equal(genericResp.status, 503);
    assert.deepEqual(await genericResp.json(), { error: 'Could not save the invoice. Try again.' });
  } finally {
    console.error = origConsoleError;
  }
});
