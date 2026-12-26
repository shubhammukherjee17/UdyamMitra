import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPartyLedger, canViewPartyBalance, partyAging, partyBalance, partyBalanceTotals, partyLedgerPeriod } from '../lib/parties/ledger.ts';
import { transformPartiesToExportRows } from '../lib/export/contactsSpreadsheet.ts';
import { generateVCard } from '../lib/export/vcard.ts';

const customer = { id: 'cust', name: 'Sample Customer', type: 'customer', openingBalance: -100, currentBalance: -9999 };
const vendor = { id: 'vend', name: 'Sample Vendor', type: 'vendor', openingBalance: 75, currentBalance: 9999 };

test('summary balances match the detailed ledger with returns, legacy and linked payments', () => {
  const records = [...entries,
    row('credit', 'cust', 'sales_credit_note', 12.33, { returnOfId: 'old-invoice' }),
    row('debit', 'vend', 'purchase_debit_note', 13.25, { returnOfId: 'bill' })];
  for (const party of [customer, vendor]) {
    for (const rows of [[], records, records.toReversed()]) {
      const { openingBalance, balance } = buildPartyLedger(party, rows);
      assert.deepEqual(partyBalance(party, rows), { openingBalance, balance });
    }
  }
});
function row(id, partyId, type, grandTotal, options = {}) {
  return { id, number: id, partyId, type, grandTotal, date: '2026-06-01', status: 'unpaid', ...options };
}
const entries = [
  row('old-invoice', 'cust', 'sale_invoice', 350, { amountPaid: 120 }),
  row('new-invoice', 'cust', 'sale_invoice', 120, { date: '2026-09-25' }),
  row('customer-receipt', 'cust', 'payment_in', 70, { linkedInvoiceId: 'old-invoice', date: '2026-09-27' }),
  row('advance', 'cust', 'payment_in', 30, { date: '2026-09-28' }),
  row('void', 'cust', 'sale_invoice', 500, { status: 'cancelled' }),
  row('void-receipt', 'cust', 'payment_in', 10, { linkedInvoiceId: 'void' }),
  row('estimate', 'cust', 'estimate', 250),
  row('bill', 'vend', 'purchase_invoice', 250, { amountPaid: 60 }),
  row('vendor-receipt', 'vend', 'payment_out', 80, { linkedInvoiceId: 'bill', date: '2026-09-27' }),
  row('vendor-advance', 'vend', 'payment_out', 20, { date: '2026-09-28' }),
  row('draft', 'vend', 'purchase_invoice', 700, { status: 'draft' }),
  row('order', 'vend', 'purchase_order', 50),
];

test('customer and vendor balances combine posted charges, opening balances, standalone payments and receipts without duplication', () => {
  const receivable = buildPartyLedger(customer, entries);
  const payable = buildPartyLedger(vendor, entries);
  assert.equal(receivable.balance, -420);
  assert.equal(payable.balance, 225);
  assert.equal(receivable.entries.find(({ id }) => id === 'legacy-receipt:old-invoice').credit, 50);
  assert.ok(!payable.entries.some(({ id }) => id.startsWith('legacy-receipt')));
  assert.ok(!receivable.entries.some(({ id }) => id.startsWith('void')));
  assert.ok(!payable.entries.some(({ id }) => id === 'draft'));
});

test('aging uses specific receipts first and reconciles its buckets to the party balance', () => {
  const today = new Date('2026-10-01T00:00:00Z');
  assert.deepEqual(partyAging(buildPartyLedger(customer, entries), today),
    { totalOutstanding: 420, d0_30: 190, d30_60: 0, d60_90: 0, d90_plus: 230 });
  assert.deepEqual(partyAging(buildPartyLedger(vendor, entries), today),
    { totalOutstanding: 225, d0_30: 55, d30_60: 0, d60_90: 0, d90_plus: 170 });
});

test('date-filtered statements carry earlier amounts and keep recorded receipts on their dates', () => {
  const statement = partyLedgerPeriod(buildPartyLedger(customer, entries), new Date('2026-09-26'), new Date('2026-09-28T23:59:59Z'));
  assert.equal(statement.openingBalance, -520);
  assert.deepEqual(statement.entries.map(({ id, runningBalance }) => [id, runningBalance]), [
    ['customer-receipt', -450], ['advance', -420],
  ]);
  assert.equal(statement.closingBalance, -420);
});

test('legacy opening-only and paid-only records remain usable with paise precision', () => {
  const legacy = { ...customer, openingBalance: undefined, currentBalance: -0.1 };
  const ledger = buildPartyLedger(legacy, [
    row('old-paid', 'cust', 'sale_invoice', 0.27, { status: 'paid' }),
    row('tiny-invoice', 'cust', 'sale_invoice', 0.2),
    row('advance', 'cust', 'payment_in', 0.3, { date: '2026-09-30' }),
  ]);
  assert.equal(ledger.openingBalance, -0.1);
  assert.equal(ledger.balance, 0);
  assert.equal(partyAging(ledger, new Date('2026-10-01')).totalOutstanding, 0);
  assert.deepEqual(partyBalanceTotals([{ currentBalance: -0.1 }, { currentBalance: -0.2 }, { currentBalance: 0.23 }]),
    { totalReceivables: 0.3, totalPayables: 0.23 });
});

test('scoped balances and contact exports do not show inaccessible balances as settled', () => {
  assert.equal(canViewPartyBalance('customer', 'sales'), true);
  assert.equal(canViewPartyBalance('vendor', 'sales'), false);
  assert.equal(canViewPartyBalance('customer', null), false);
  assert.equal(canViewPartyBalance('vendor', 'both'), true);
  const visible = { ...customer, currentBalance: buildPartyLedger(customer, entries).balance, balanceAvailable: true };
  const hidden = { ...vendor, currentBalance: 0, balanceAvailable: false };
  const [visibleRow, hiddenRow] = transformPartiesToExportRows([visible, hidden]);
  assert.deepEqual([visibleRow['Current Balance (₹)'], visibleRow['Balance Status']], [420, 'To Receive']);
  assert.deepEqual([hiddenRow['Current Balance (₹)'], hiddenRow['Balance Status']], ['', 'Unavailable']);
  assert.match(generateVCard(visible), /420\.00/);
  assert.doesNotMatch(generateVCard(hidden), /Balance:/);
});
