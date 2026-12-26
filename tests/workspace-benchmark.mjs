import assert from 'node:assert/strict';
import { buildPartyLedger, partyBalance } from '../lib/parties/ledger.ts';
import { searchWorkspace } from '../lib/workspace/search.ts';
import { topFive } from '../lib/workspace/ranking.ts';

const party = { id: 'one', openingBalance: 0 };
const invoices = Array.from({ length: 100000 }, (_, i) => ({
  id: String(i), number: 'INV-' + i, type: 'sale_invoice', status: 'unpaid', partyId: party.id,
  grandTotal: 10.25, date: '2026-12-' + String(i % 28 + 1).padStart(2, '0'),
}));
const source = { invoices, sales: true, parties: [], items: [] };
function benchmark(label, action, expected) {
  const times = [];
  for (let i = 0; i < 7; i++) {
    const start = performance.now();
    assert.equal(action(), expected);
    times.push(performance.now() - start);
  }
  console.log(label, 'median ms', times.sort((a, b) => a - b)[3].toFixed(1));
}
benchmark('Detailed ledger', () => buildPartyLedger(party, invoices).balance, -1025000);
benchmark('Summary balance', () => partyBalance(party, invoices).balance, -1025000);
benchmark('Broad search', () => searchWorkspace('inv', source).invoices.length, 5);
const recent = () => invoices.toSorted((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 5);
const expected = recent().map(row => row.id).join(',');
benchmark('Recent invoices, full sort', () => recent().map(row => row.id).join(','), expected);
benchmark('Recent invoices, bounded ranking', () =>
  topFive(invoices, row => Date.parse(row.date)).map(row => row.id).join(','), expected);
