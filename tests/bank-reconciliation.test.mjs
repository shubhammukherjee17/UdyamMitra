import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const aliases = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier.startsWith('@/') ? new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href : specifier, context);
  },
});
const { parseStatementCsv, parseStatementMoney, exactCandidate, paymentCandidate, expenseCandidate, statementTotals } =
  await import('../lib/banking/reconciliation.ts');
aliases.deregister();

const columns = 'Date,Transaction ID,Description,Debit,Credit';

test('CSV import keeps reference zeroes and parses grouped INR values without losing paise', () => {
  const [credit, debit] = parseStatementCsv(`\uFEFF${columns}\r\n2026-12-01,001,"Paid, thank you",,"1,23,456.78"\r\n2026-12-02,002,Fee,20.15,0\r\n`);
  assert.deepEqual(credit, { date: '2026-12-01', reference: '001', description: 'Paid, thank you', amountPaise: 12_345_678 });
  assert.equal(debit.amountPaise, -2015);
  assert.equal(parseStatementMoney('-0.02'), -2);
  assert.throws(() => parseStatementMoney('10.001'));
  for (const row of [
    '2026-02-30,id,Invalid date,0,1',
    '2026-12-02,id,Two directions,1,1',
    '2026-12-02,id,Negative debit,-1,0',
    '2026-12-02,,Missing reference,1,0',
  ]) assert.throws(() => parseStatementCsv(`${columns}\n${row}\n`), /Row 2/);
});

test('exact matching uses the bank date and amount and leaves ambiguous matches for review', () => {
  const base = { id: 'payment-a', type: 'payment_in', grandTotal: 42, status: 'paid', partyName: 'Customer',
    number: 'R-001', date: '2026-12-01T20:00:00.000Z', paymentSource: 'collection' };
  const candidate = paymentCandidate(base, 'bank', 'INV-1');
  const requested = { date: '2026-12-02', reference: 'invoice unknown', amountPaise: 4200 };
  assert.equal(candidate.date, requested.date);
  assert.equal(exactCandidate(requested, [candidate]), candidate);
  const other = paymentCandidate({ ...base, id: 'payment-b', number: 'R-002' }, 'bank');
  assert.equal(exactCandidate(requested, [candidate, other]), undefined);
  assert.equal(exactCandidate({ ...requested, reference: 'inv-1' }, [candidate, other]), candidate);
  assert.equal(paymentCandidate({ ...base, bankAccountId: 'elsewhere' }, 'bank'), null);
  assert.equal(expenseCandidate({ date: requested.date, amount: 42, paymentMethod: 'cash' }), null);
  assert.equal(statementTotals(1000, 1000, [{ amountPaise: 300 }, { amountPaise: -300 }]).unmatched, 2);
});
