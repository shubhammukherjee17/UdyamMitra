import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore';

const projectId = 'demo-udyammitra-rbac-test';
const ticketId = '11111111-1111-4111-8111-111111111111';
const ticketPath = 'businesses/support-qa/supportRequesters/staff/supportTickets';
const payload = () => ({ category: 'technical', message: 'Ticket from the synthetic workspace.\nSecond line.', createdAt: serverTimestamp(), status: 'open' });
let environment;
const db = uid => uid ? environment.authenticatedContext(uid).firestore() : environment.unauthenticatedContext().firestore();

before(async () => {
  environment = await initializeTestEnvironment({ projectId });
  await environment.withSecurityRulesDisabled(async context => {
    const admin = context.firestore();
    await setDoc(doc(admin, 'businesses/support-qa'), { ownerId: 'support-owner' });
    await setDoc(doc(admin, 'businesses/support-qa/members/staff'), { status: 'active' });
    await setDoc(doc(admin, 'businesses/support-qa/members/colleague'), { status: 'active' });
    await setDoc(doc(admin, 'businesses/support-qa/members/revoked'), { status: 'revoked' });
    await setDoc(doc(admin, 'businesses/another-support-qa'), { ownerId: 'outsider' });
  });
});

after(async () => { await environment?.cleanup(); });

test('workspace members can save, retrieve and retry their own ticket with the same reference', async () => {
  const firestore = db('staff');
  const reference = doc(firestore, ticketPath, ticketId);
  const save = () => runTransaction(firestore, async transaction => {
    if (!(await transaction.get(reference)).exists()) transaction.set(reference, payload());
  });
  await assertSucceeds(save());
  await assertSucceeds(save());
  const ticket = await assertSucceeds(getDoc(reference));
  assert.equal(ticket.id, ticketId);
  assert.equal(ticket.get('status'), 'open');
  assert.ok(ticket.get('createdAt') instanceof Timestamp);
  const listing = await assertSucceeds(getDocs(query(collection(firestore, ticketPath), orderBy('createdAt', 'desc'), limit(25))));
  assert.deepEqual(listing.docs.map(row => row.id), [ticketId]);
  const owner = db('support-owner');
  await assertSucceeds(setDoc(doc(owner, 'businesses/support-qa/supportRequesters/support-owner/supportTickets', ticketId), payload()));
});

test('ticket contents and collection reads stay private across requester, role, revocation and workspace boundaries', async () => {
  for (const actor of [null, 'colleague', 'support-owner', 'outsider']) {
    const firestore = db(actor);
    await assertFails(getDoc(doc(firestore, ticketPath, ticketId)));
    await assertFails(getDocs(query(collection(firestore, ticketPath), limit(25))));
    await assertFails(setDoc(doc(firestore, ticketPath, '22222222-2222-4222-8222-222222222222'), payload()));
  }
  for (const [actor, business] of [['revoked', 'support-qa'], ['staff', 'another-support-qa']]) {
    const path = `businesses/${business}/supportRequesters/${actor}/supportTickets`;
    await assertFails(getDoc(doc(db(actor), path, ticketId)));
    await assertFails(setDoc(doc(db(actor), path, ticketId), payload()));
  }
});

test('submission schema rejects invalid fields and requesters cannot overwrite or delete records', async () => {
  const firestore = db('staff');
  const entries = collection(firestore, ticketPath);
  const fresh = doc(entries, '33333333-3333-4333-8333-333333333333');
  for (const data of [{ category: 'invalid' }, { message: ' \n\t ' }, { message: 'a'.repeat(3001) },
    { status: 'resolved' }, { createdAt: Timestamp.fromMillis(0) }, { staffNote: 'forged' }]) {
    await assertFails(setDoc(fresh, { ...payload(), ...data }));
  }
  await assertFails(setDoc(doc(entries, 'invalid-reference'), payload()));
  await assertFails(getDocs(entries));
  await assertFails(getDocs(query(entries, limit(26))));
  await assertFails(updateDoc(doc(entries, ticketId), { status: 'resolved' }));
  await assertFails(deleteDoc(doc(entries, ticketId)));
});
