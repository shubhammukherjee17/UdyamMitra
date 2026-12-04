import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { after, before, test } from 'node:test';
import { deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

assert.match(process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
assert.match(process.env.FIRESTORE_EMULATOR_HOST ?? '', /^127\.0\.0\.1:\d+$/);
process.env.FIREBASE_PROJECT_ID = 'demo-udyammitra-auth-test';
const aliases = registerHooks({ resolve(specifier, context, nextResolve) {
  return nextResolve(specifier.startsWith('@/') ? new URL(`../../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context);
} });
const { POST } = await import('../../app/api/banking/reconciliation/route.ts');
const { POST: POST_EXPENSE } = await import('../../app/api/expenses/route.ts');
const { getFirebaseAdmin } = await import('../../lib/firebase/admin.ts');
const { statementTotals } = await import('../../lib/banking/reconciliation.ts');
const app = getFirebaseAdmin();
const db = getFirestore(app);
const business = db.collection('businesses').doc();
const accounts = business.collection('bank_accounts');
const primary = accounts.doc('primary');
const secondary = accounts.doc('secondary');
const tokens = {};

before(async () => {
  const batch = db.batch();
  for (const [actor, permissions] of [
    ['owner', null], ['banker', { banking: 'edit', sales: 'view', expenses: 'view' }], ['viewer', { banking: 'view' }],
    ['bank-only', { banking: 'edit' }], ['outsider', null],
  ]) {
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=synthetic`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `reconcile-${actor}@example.test`, password: 'Synthetic-test-only!', returnSecureToken: true }),
    });
    assert.equal(response.status, 200);
    const { idToken, localId } = await response.json();
    tokens[actor] = idToken;
    if (permissions) batch.set(business.collection('members').doc(localId), { status: 'active', permissions });
    else if (actor === 'owner') batch.set(business, { ownerId: localId });
  }
  for (const account of [primary, secondary]) batch.set(account, { type: 'bank', name: account.id, openingBalance: 50, currentBalance: 77 });
  batch.set(business.collection('transactions').doc('receipt'), { type: 'payment_in', number: 'R-1', grandTotal: 42, status: 'paid', date: '2026-12-01' });
  batch.set(business.collection('expenses').doc('bank-fee'), { amount: 10, paymentMethod: 'bank', categoryName: 'Fees', date: '2026-12-01' });
  batch.set(business.collection('expenses').doc('cash-fee'), { amount: 10, paymentMethod: 'cash', date: '2026-12-01' });
  await batch.commit();
});

after(async () => { await deleteApp(app); aliases.deregister(); });

const send = (input, actor = 'banker', route = POST) => route(new Request('http://localhost/api/banking/reconciliation', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${tokens[actor]}` } : {}) },
  body: JSON.stringify({ businessId: business.id, ...(route === POST ? { accountId: primary.id } : {}), ...input }),
}));

const csvLine = (reference, amountPaise, date = '2026-12-01') => ({ date, reference, amountPaise, description: 'Synthetic CSV record' });

test('imports are atomic, ignore exact duplicate files and reject overlap, while matches are exclusive across accounts', async () => {
  const rows = [csvLine('R-1', 4200), csvLine('FEE-1', -1000, '2026-12-02'), csvLine('NEW', 500)];
  const statement = { action: 'import', openingPaise: 5000, closingPaise: 8700, rows };
  for (const [actor, status] of [[null, 401], ['viewer', 403], ['outsider', 403]]) assert.equal((await send(statement, actor)).status, status);
  assert.equal((await send({ ...statement, closingPaise: 0 })).status, 400);
  assert.equal((await send({ ...statement, closingPaise: 13400, rows: [rows[0], rows[0]] })).status, 400);
  const imports = await Promise.all([statement, { ...statement, rows: [...rows].reverse() }].map(input => send(input)));
  for (const response of imports) assert.equal(response.status, 200, await response.clone().text());
  const records = await Promise.all(imports.map(response => response.json()));
  assert.equal(records[0].statementId, records[1].statementId);
  assert.equal(records.filter(record => record.alreadyImported).length, 1);
  assert.equal((await primary.collection('statements').get()).size, 1);
  assert.equal((await send({ ...statement, openingPaise: 0, closingPaise: 4300, rows: [rows[0], csvLine('fresh', 100)] })).status, 409);
  assert.equal((await primary.collection('statement_rows').get()).size, 3);
  assert.equal((await primary.get()).get('currentBalance'), 77);
  assert.equal((await primary.get()).get('hasStatements'), true);

  assert.equal((await send({ ...statement, accountId: secondary.id })).status, 200);
  const getRows = async account => (await account.collection('statement_rows').get()).docs.map(doc => ({ ...doc.data(), id: doc.id }));
  const current = await getRows(primary);
  const receiptRow = current.find(row => row.reference === 'R-1');
  const feeRow = current.find(row => row.reference === 'FEE-1');
  const alternate = (await getRows(secondary)).find(row => row.reference === 'R-1');
  const match = { action: 'match', kind: 'payment', recordId: 'receipt', rowId: receiptRow.id, matchId: randomUUID() };
  assert.equal((await send(match, 'bank-only')).status, 403);
  assert.equal((await send({ ...match, rowId: current.find(row => row.reference === 'NEW').id })).status, 409);
  assert.equal((await send(match)).status, 200);
  assert.equal((await send({ ...match, matchId: randomUUID() })).status, 200);
  assert.equal((await send({ ...match, accountId: secondary.id, rowId: alternate.id })).status, 409);
  const expenseMatch = { action: 'match', kind: 'expense', recordId: 'bank-fee', rowId: feeRow.id, matchId: randomUUID() };
  assert.equal((await send({ ...expenseMatch, recordId: 'cash-fee' })).status, 409);
  assert.equal((await send(expenseMatch)).status, 200);
  const matched = await getRows(primary);
  assert.deepEqual(statementTotals(5000, 8700, matched), { matched: 2, unmatched: 1, reconciledPaise: 8200, differencePaise: 500 });
  await business.collection('transactions').doc('last-receipt').set({
    type: 'payment_in', number: 'R-2', grandTotal: 5, status: 'paid', date: '2026-12-01',
  });
  assert.equal((await send({ ...match, recordId: 'last-receipt',
    rowId: current.find(row => row.reference === 'NEW').id, matchId: randomUUID() })).status, 200);
  assert.deepEqual(statementTotals(5000, 8700, await getRows(primary)), { matched: 3, unmatched: 0, reconciledPaise: 8700, differencePaise: 0 });
  const removeExpense = { action: 'remove', expenseIds: ['bank-fee'] };
  assert.equal((await send(removeExpense, 'owner', POST_EXPENSE)).status, 409);
  assert.equal((await send({ action: 'unmatch', rowId: feeRow.id, matchId: randomUUID() })).status, 409);
  assert.equal((await send({ action: 'unmatch', rowId: feeRow.id, matchId: expenseMatch.matchId })).status, 200);
  assert.equal((await send(removeExpense, 'owner', POST_EXPENSE)).status, 200);
  assert.equal((await primary.get()).get('currentBalance'), 77);
});
