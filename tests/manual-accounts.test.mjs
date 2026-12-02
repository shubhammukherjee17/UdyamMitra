import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AccountChangeError, manualAccountTotals, mergeAccountEdit, readAccount, validateAccount } from '../lib/banking/accounts.ts';

const bank = { name: 'Main bank', type: 'bank', openingBalance: 100.23, currentBalance: -25.18, accountNumber: '', ifscCode: '' };

test('manual balances retain valid signs and paise while bank details are normalized', () => {
  assert.deepEqual(validateAccount({ ...bank, name: ' Main bank ', accountNumber: ' 0012 ', ifscCode: ' sbIN0TEST01 ' }),
    { ...bank, accountNumber: '0012', ifscCode: 'SBIN0TEST01' });
  assert.deepEqual(validateAccount({ ...bank, type: 'cash', accountNumber: '9988', ifscCode: 'HDFC0TEST01' }), { ...bank, type: 'cash' });
  for (const openingBalance of [NaN, Infinity, 1.001, 1_000_000_000.01]) {
    assert.throws(() => validateAccount({ ...bank, openingBalance }), /Enter a balance/);
  }
  assert.throws(() => validateAccount({ ...bank, name: '   ' }), /account name/);
});

test('legacy records use the Firestore ID and fall back to the stored opening balance', () => {
  const account = readAccount('actual-id', { id: 'legacy-id', ...bank, currentBalance: undefined });
  assert.equal(account.id, 'actual-id');
  assert.equal(account.currentBalance, 100.23);
  assert.throws(() => readAccount('invalid-id', { ...bank, openingBalance: NaN, currentBalance: NaN }), /invalid/);
});

test('manual totals use current balances and sum in paise', () => {
  assert.deepEqual(manualAccountTotals([bank, { ...bank, currentBalance: 25.29 },
    { ...bank, type: 'cash', currentBalance: 0.1 }, { ...bank, type: 'cash', currentBalance: 0.2 }]),
  { bank: 0.11, cash: 0.3, total: 0.41 });
});

test('an edit preserves independent changes and rejects conflicting balance changes', () => {
  const latest = { ...bank, currentBalance: 140 };
  const result = mergeAccountEdit(bank, latest, { ...bank, name: 'Renamed' });
  assert.equal(result.name, 'Renamed');
  assert.equal(result.currentBalance, 140);
  assert.throws(() => mergeAccountEdit(bank, latest, { ...bank, currentBalance: 200 }), AccountChangeError);
  assert.equal(mergeAccountEdit(bank, latest, { ...bank, currentBalance: 140 }).currentBalance, 140);
});
