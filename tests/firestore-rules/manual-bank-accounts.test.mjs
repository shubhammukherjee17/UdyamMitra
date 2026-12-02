import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';

const projectId = 'demo-udyammitra-rbac-test';
const root = 'businesses/banking-qa';
const path = root + '/bank_accounts';
let environment;
const auth = uid => uid ? environment.authenticatedContext(uid).firestore() : environment.unauthenticatedContext().firestore();
const bank = { name: 'Synthetic bank', type: 'bank', accountNumber: '0012', ifscCode: 'TEST0TEST01', openingBalance: -10.25, currentBalance: -10.25 };
const cash = { name: 'Synthetic till', type: 'cash', openingBalance: 0.01, currentBalance: 0.01 };

before(async () => {
  environment = await initializeTestEnvironment({ projectId });
  await environment.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, root), { ownerId: 'banking-owner' });
    for (const [uid, permissions] of [['editor', { banking: 'edit' }], ['viewer', { banking: 'view' }], ['staff', { sales: 'edit' }]]) {
      await setDoc(doc(db, root + '/members/' + uid), { role: 'custom', status: 'active', permissions });
    }
    await setDoc(doc(db, path, 'legacy'), { id: 'legacy-embedded-id', type: 'cash', name: 'Legacy cash', openingBalance: 7.02 });
  });
});

after(async () => { await environment?.cleanup(); });

test('owner and banking editor can create and update manual balances and owner can delete them', async () => {
  const owner = auth('banking-owner');
  const editor = auth('editor');
  const bankRef = doc(owner, path, 'bank');
  const cashRef = doc(editor, path, 'cash');
  await assertSucceeds(setDoc(bankRef, bank));
  await assertSucceeds(setDoc(cashRef, cash));
  await assertSucceeds(updateDoc(doc(editor, path, 'bank'), { openingBalance: 899.99, currentBalance: 234.56 }));
  const saved = await assertSucceeds(getDoc(bankRef));
  assert.equal(saved.get('openingBalance'), 899.99);
  assert.equal(saved.get('currentBalance'), 234.56);
  await assertFails(deleteDoc(cashRef));
  await assertSucceeds(deleteDoc(doc(owner, path, 'cash')));
  assert.equal((await getDoc(doc(owner, path, 'cash'))).exists(), false);
});

test('view-only, unrelated, and unauthenticated users cannot modify bank accounts', async () => {
  const view = auth('viewer');
  await assertSucceeds(getDocs(collection(view, path)));
  for (const uid of ['viewer', 'staff', 'outsider', null]) {
    const db = auth(uid);
    await assertFails(setDoc(doc(db, path, 'unauthorized'), bank));
    await assertFails(updateDoc(doc(db, path, 'bank'), { currentBalance: 0 }));
    await assertFails(deleteDoc(doc(db, path, 'bank')));
    if (uid !== 'viewer') await assertFails(getDoc(doc(db, path, 'bank')));
  }
});

test('creation and updates reject malformed balances, unexpected fields, and bank details on cash accounts', async () => {
  const db = auth('banking-owner');
  const fresh = doc(db, path, 'invalid');
  for (const update of [{ openingBalance: 2 }, { openingBalance: 1.001, currentBalance: 1.001 },
    { openingBalance: NaN, currentBalance: NaN }, { currentBalance: Infinity }, { name: '  ' },
    { type: 'wallet' }, { id: 'forged' }]) await assertFails(setDoc(fresh, { ...bank, ...update }));
  await assertFails(setDoc(fresh, { ...cash, accountNumber: '9988' }));
  await assertFails(updateDoc(doc(db, path, 'bank'), { tracking: true }));
  await assertFails(updateDoc(doc(db, path, 'bank'), { currentBalance: 2.999 }));
  const legacy = doc(db, path, 'legacy');
  await assertSucceeds(updateDoc(legacy, { currentBalance: 7.02, name: 'Renamed legacy' }));
  const saved = await getDoc(legacy);
  assert.equal(saved.get('id'), 'legacy-embedded-id');
  assert.equal(saved.get('currentBalance'), 7.02);
});
