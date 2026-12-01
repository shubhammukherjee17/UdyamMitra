import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { serverTimestamp, Timestamp } from 'firebase/firestore';
import { PROJECT_ID, seedFirestore } from '../fixtures/firestore.mjs';

const email = 'employee@example.test';
const uid = 'employee';
const root = 'businesses/biz_main';
const invitePath = `${root}/invites/${email}`;
const memberPath = `${root}/members/${uid}`;
let env;

before(async () => {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!/^127\.0\.0\.1:\d+$/.test(host ?? '')) throw new Error('Run npm run test:rules.');
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { host: '127.0.0.1', port: Number(host.split(':')[1]),
      rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
  });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await seedFirestore(env);
});

const context = (id, claims) => env.authenticatedContext(id, claims).firestore();
const recipient = (claims = {}) => context(uid, { email, email_verified: true, ...claims });
const pending = (until = Date.now() + 60 * 60_000) => ({
  email, role: 'billing_executive', permissions: { sales: 'edit' }, invitedBy: 'owner_user',
  businessId: 'biz_main', status: 'pending', expiresAtUtc: Timestamp.fromMillis(until),
});
const membership = (overrides = {}) => ({
  uid, email, status: 'active', role: 'billing_executive', permissions: { sales: 'edit' },
  invitedBy: 'owner_user', ...overrides,
});
const acceptance = () => ({ status: 'accepted', acceptedByUid: uid, acceptedAt: serverTimestamp() });
function claim(db, member = membership()) {
  const batch = db.batch();
  batch.set(db.doc(memberPath), member);
  batch.update(db.doc(invitePath), acceptance());
  return batch.commit();
}
const seedInvite = (data) => env.withSecurityRulesDisabled((ctx) => ctx.firestore().doc(invitePath).set(data));

test('Only the owner can create one active invitation for an email', async () => {
  const owner = context('owner_user');
  await assertFails(context('manager_user').doc(invitePath).set(pending()));
  await assertFails(owner.doc(invitePath).set({ ...pending(), role: 'owner' }));
  await assertFails(owner.doc(invitePath).set(pending(Date.now() + 9 * 86400_000)));
  await assertSucceeds(owner.doc(invitePath).set(pending()));
  await assertFails(owner.doc(invitePath).set(pending()));
  await assertFails(owner.doc(invitePath).update({ deliveryAttemptAt: Timestamp.now() }));
});

test('A verified recipient claims the exact pending role in one atomic write', async () => {
  const owner = context('owner_user');
  await assertSucceeds(owner.doc(invitePath).set(pending()));
  const employee = recipient();
  const eligible = await assertSucceeds(employee.collectionGroup('invites').where('email', '==', email).where('status', '==', 'pending').get());
  assert.equal(eligible.size, 1);
  await assertFails(recipient({ email_verified: false }).doc(invitePath).get());
  await assertFails(employee.doc(memberPath).set(membership()));
  await assertFails(employee.doc(invitePath).update(acceptance()));
  await assertFails(claim(employee, membership({ permissions: { sales: 'edit', banking: 'edit' } })));
  await assertFails(claim(recipient({ email: 'other@example.test' })));
  await assertFails(claim(recipient({ email_verified: false })));
  await assertSucceeds(claim(employee));
  assert.equal((await assertSucceeds(employee.doc(memberPath).get())).data().role, 'billing_executive');
  assert.equal((await assertSucceeds(owner.doc(invitePath).get())).data().status, 'accepted');
  await assertFails(claim(employee));
});

test('Expired, legacy and revoked invitations cannot create membership', async () => {
  const employee = recipient();
  const owner = context('owner_user');
  await assertFails(claim(employee));
  const legacy = pending();
  delete legacy.expiresAtUtc;
  await seedInvite(legacy);
  await assertFails(claim(employee));
  await seedInvite(pending(Date.now() - 60_000));
  await assertFails(claim(employee));
  await assertSucceeds(owner.doc(invitePath).set(pending()));
  await assertSucceeds(owner.doc(invitePath).delete());
  await assertFails(claim(employee));
});

test('Invitations cannot reactivate a revoked member or create privileged staff', async () => {
  const owner = context('owner_user');
  await assertFails(owner.doc(memberPath).set(membership({ role: 'owner' })));
  await assertSucceeds(owner.doc(memberPath).set(membership({ status: 'revoked' })));
  await assertSucceeds(owner.doc(invitePath).set(pending()));
  await assertFails(claim(recipient()));
  assert.equal((await assertSucceeds(owner.doc(memberPath).get())).data().status, 'revoked');
});
