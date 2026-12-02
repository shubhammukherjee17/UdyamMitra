import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { after, test } from 'node:test';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  confirmPasswordReset, connectAuthEmulator, createUserWithEmailAndPassword,
  getAuth, GoogleAuthProvider, signInWithCredential, signInWithEmailAndPassword, signOut, verifyPasswordResetCode,
} from 'firebase/auth';
import {
  collection, connectFirestoreEmulator, doc, getDocFromServer, getDocsFromServer, getFirestore,
  query, setDoc, where, writeBatch,
} from 'firebase/firestore';

const projectId = 'demo-udyammitra-auth-test';
assert.match(process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
const authOrigin = 'http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST;
const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');

const resolver = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      return nextResolve(new URL(`../../${specifier.slice(2)}.ts`, import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  },
});
const { completeInitialWorkspace } = await import('../../lib/firebase/onboarding.ts');
const { requestPasswordReset } = await import('../../lib/firebase/passwordRecovery.ts');
const { OWNER_PERMISSIONS } = await import('../../types/team.ts');

const apps = [];
const initialPassword = 'Only-For-The-Auth-Emulator-2026';
const input = { businessName: 'Sample Clinic', industry: 'clinic', gstin: '', adminName: 'Sample Owner', phone: '+91 55555 01000' };

function connect(name) {
  const app = initializeApp({ projectId, apiKey: 'synthetic', authDomain: projectId + '.firebaseapp.com' }, name);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, authOrigin, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, host, Number(port));
  return { auth, db };
}

async function accounts(name) {
  const { auth, db } = connect(name);
  const email = `${name}@example.test`;
  const { user } = await createUserWithEmailAndPassword(auth, email, initialPassword);
  return { auth, db, user, email };
}

async function owned(db, uid) {
  return (await getDocsFromServer(query(collection(db, 'businesses'), where('ownerId', '==', uid)))).docs;
}

after(async () => {
  await Promise.all(apps.map((app) => deleteApp(app)));
  resolver.deregister();
});

test('email signup creates an atomic clinic workspace and remains linked after logout and sign-in', async () => {
  const { auth, db, user, email } = await accounts('email-signup');
  const { businessId, completedNow } = await completeInitialWorkspace(db, user, input);
  assert.equal(completedNow, true);
  const profilePath = `users/${user.uid}`;
  const businessPath = `businesses/${businessId}`;
  const [profile, member, clinic] = await Promise.all([
    getDocFromServer(doc(db, profilePath)),
    getDocFromServer(doc(db, `${businessPath}/members/${user.uid}`)),
    getDocFromServer(doc(db, `${businessPath}/clinic_settings/general`)),
  ]);
  assert.equal(profile.get('currentBusinessId'), businessId);
  assert.equal(profile.get('onboardingCompleted'), true);
  assert.equal(member.get('role'), 'owner');
  assert.deepEqual(member.get('permissions'), OWNER_PERMISSIONS);
  assert.equal(clinic.get('clinicName'), input.businessName);
  await signOut(auth);
  await assert.rejects(getDocFromServer(doc(db, profilePath)), { code: 'permission-denied' });
  const returning = (await signInWithEmailAndPassword(auth, email, initialPassword)).user;
  assert.equal(returning.uid, user.uid);
  assert.equal((await getDocFromServer(doc(db, profilePath))).get('currentBusinessId'), businessId);
  assert.deepEqual(await completeInitialWorkspace(db, returning, input), { businessId, completedNow: false });
});

test('an interrupted Google account can finish setup with its original Firebase identity', async () => {
  const { auth, db } = connect('google-signup');
  const google = GoogleAuthProvider.credential(JSON.stringify({
    sub: 'google-emulator-only', email: 'google@example.test', email_verified: true, name: 'Google Test User',
  }));
  const signedIn = (await signInWithCredential(auth, google)).user;
  assert.equal(signedIn.providerData[0].providerId, 'google.com');
  assert.equal((await getDocFromServer(doc(db, 'users', signedIn.uid))).exists(), false);
  await signOut(auth);
  const resumed = (await signInWithCredential(auth, google)).user;
  assert.equal(resumed.uid, signedIn.uid);
  const setup = await completeInitialWorkspace(db, resumed, { ...input, industry: 'retail' });
  assert.equal((await owned(db, resumed.uid)).length, 1);
  assert.equal((await getDocFromServer(doc(db, 'users', resumed.uid))).get('currentBusinessId'), setup.businessId);
  await assert.rejects(getDocFromServer(doc(db, 'businesses', setup.businessId, 'clinic_settings', 'general')),
    { code: 'permission-denied' });
});

test('a denied setup write is rolled back and the existing Auth account can retry', async () => {
  const { db, user } = await accounts('failed-write');
  const business = doc(db, 'businesses', 'invalid-retail-bootstrap');
  const profile = doc(db, 'users', user.uid);
  const batch = writeBatch(db);
  batch.set(business, { ownerId: user.uid, name: 'Invalid test setup', industry: 'retail' });
  batch.set(doc(business, 'members', user.uid), { uid: user.uid, role: 'owner', status: 'active' });
  batch.set(doc(business, 'clinic_settings', 'general'), { clinicName: 'Invalid for retail' });
  batch.set(profile, { currentBusinessId: business.id, onboardingCompleted: true });
  await assert.rejects(batch.commit(), { code: 'permission-denied' });
  assert.equal((await getDocFromServer(profile)).exists(), false);
  assert.equal((await owned(db, user.uid)).length, 0);
  const result = await completeInitialWorkspace(db, user, input);
  assert.equal(result.completedNow, true);
  assert.equal((await owned(db, user.uid)).length, 1);
});

test('concurrent browser sessions use the same first workspace', async () => {
  const first = await accounts('concurrent-setup');
  const second = connect('concurrent-setup-second');
  const user = (await signInWithEmailAndPassword(second.auth, first.email, initialPassword)).user;
  const results = await Promise.all([
    completeInitialWorkspace(first.db, first.user, input),
    completeInitialWorkspace(second.db, user, { ...input, businessName: 'Another attempt' }),
  ]);
  assert.equal(results[0].businessId, results[1].businessId);
  assert.equal(results.filter(({ completedNow }) => completedNow).length, 1);
  assert.equal((await owned(first.db, first.user.uid)).length, 1);
});

test('legacy recovery links the original business and preserves saved clinic settings', async () => {
  const { db, user } = await accounts('legacy-setup');
  const business = doc(db, 'businesses', 'legacy-clinic');
  await setDoc(business, { ownerId: user.uid, name: 'Original clinic', industry: 'clinic', address: 'Existing address' });
  await setDoc(doc(business, 'clinic_settings', 'general'), { clinicName: 'Original clinic', billPrefix: 'EXISTING' });
  const result = await completeInitialWorkspace(db, user, input);
  assert.equal(result.businessId, business.id);
  assert.equal((await owned(db, user.uid)).length, 1);
  assert.equal((await getDocFromServer(business)).get('name'), 'Original clinic');
  assert.equal((await getDocFromServer(doc(business, 'clinic_settings', 'general'))).get('billPrefix'), 'EXISTING');
  assert.equal((await getDocFromServer(doc(business, 'members', user.uid))).get('role'), 'owner');
});

test('bootstrap permissions cannot add an owner or clinic settings to another workspace', async () => {
  const owner = await accounts('original-owner');
  const outsider = await accounts('other-user');
  const { businessId } = await completeInitialWorkspace(owner.db, owner.user, { ...input, industry: 'retail' });
  const target = doc(outsider.db, 'businesses', businessId);
  const batch = writeBatch(outsider.db);
  batch.set(target, { ownerId: outsider.user.uid, industry: 'clinic' });
  batch.set(doc(target, 'members', outsider.user.uid), { uid: outsider.user.uid, role: 'owner', status: 'active' });
  batch.set(doc(target, 'clinic_settings', 'general'), { clinicName: 'Other workspace' });
  await assert.rejects(batch.commit(), { code: 'permission-denied' });
  assert.equal((await getDocFromServer(doc(owner.db, 'businesses', businessId))).get('ownerId'), owner.user.uid);
});

test('password reset preserves the account and workspace, with neutral feedback for unknown email', async () => {
  const { auth, db, user, email } = await accounts('password-recovery');
  const { businessId } = await completeInitialWorkspace(db, user, input);
  const continueUrl = 'http://localhost:3000/login?team=1';
  const nextPassword = 'Replacement-For-The-Auth-Emulator';
  await signOut(auth);
  await requestPasswordReset(auth, 'unknown@example.test', continueUrl);
  await requestPasswordReset(auth, email, continueUrl);
  const response = await fetch(`${authOrigin}/emulator/v1/projects/${projectId}/oobCodes`);
  assert.equal(response.status, 200);
  const { oobCodes } = await response.json();
  assert.ok(!oobCodes.some((code) => code.email === 'unknown@example.test'));
  const entry = oobCodes.find((code) => code.email === email && code.requestType === 'PASSWORD_RESET');
  assert.ok(entry);
  assert.equal(new URL(entry.oobLink).searchParams.get('continueUrl'), continueUrl);
  assert.equal(await verifyPasswordResetCode(auth, entry.oobCode), email);
  await confirmPasswordReset(auth, entry.oobCode, nextPassword);
  await assert.rejects(verifyPasswordResetCode(auth, entry.oobCode));
  await assert.rejects(signInWithEmailAndPassword(auth, email, initialPassword));
  const returning = (await signInWithEmailAndPassword(auth, email, nextPassword)).user;
  assert.equal(returning.uid, user.uid);
  assert.equal((await getDocFromServer(doc(db, 'users', user.uid))).get('currentBusinessId'), businessId);
});
