import assert from 'node:assert/strict';
import { test } from 'node:test';
import { workspaceCreateAction, workspaceRoutePermission } from '../lib/workspace/navigation.ts';
import { searchWorkspace } from '../lib/workspace/search.ts';
import { pageWindow } from '../lib/workspace/pagination.ts';

test('table ranges cover every row and clamp after last-page deletion', () => {
  assert.deepEqual(pageWindow(0, 0), { page: 0, last: 0, start: 0, end: 0, total: 0 });
  assert.equal(pageWindow(50, 1).page, 0);
  const rows = Array.from({ length: 10003 }, (_, i) => i);
  const shown = [];
  for (let page = 0; page <= pageWindow(rows.length, 0).last; page++) {
    const { start, end } = pageWindow(rows.length, page);
    assert.ok(end - start <= 50);
    shown.push(...rows.slice(start, end));
  }
  assert.deepEqual(shown, rows);
});

test('broad search keeps late exact matches in stable order and respects barcode access', () => {
  const items = [
    ...Array.from({ length: 10000 }, (_, id) => ({ id: String(id), name: 'ABC prefix' })),
    ...Array.from({ length: 6 }, (_, id) => ({ id: 'match' + id, name: 'abc' })),
    { id: 'serial', name: 'Other', barcode: '98765' },
  ];
  assert.deepEqual(searchWorkspace('abc', { ...source, items }).items.map(x => x.row.id),
    ['match0', 'match1', 'match2', 'match3', 'match4']);
  assert.equal(searchWorkspace('98765', { ...source, items }).items[0].row.id, 'serial');
  assert.deepEqual(searchWorkspace('98765', { ...source, items, inventory: false }).items, []);
});

test('workspace actions and deep routes match the module and edit level', () => {
  assert.deepEqual(workspaceCreateAction((module, level) => module === 'purchases' && level === 'edit'),
    { href: '/purchases/new', label: 'New Purchase Bill' });
  assert.equal(workspaceCreateAction((_, level) => level === 'view'), null);
  for (const [path, module, level] of [
    ['/sales/inv/payment/new', 'sales', 'edit'], ['/sales/inv', 'sales', 'view'],
    ['/inventory/item-1', 'inventory', 'edit'], ['/inventory', 'inventory', 'view'],
    ['/parties/buyer', 'parties', 'edit'], ['/purchases/bill', 'purchases', 'view'],
    ['/purchases/orders/new', 'purchases', 'edit'], ['/banking/account', 'banking', 'edit'],
    ['/settings', 'settings', 'view'],
  ]) assert.deepEqual(workspaceRoutePermission(path), { module, level });
  assert.equal(workspaceRoutePermission('/support'), undefined);
});

const source = {
  sales: true, purchases: true, partyAccess: true, inventory: true, editParties: false, editInventory: false,
  invoices: [
    ...Array.from({ length: 8 }, (_, index) => ({ id: String(index), type: 'sale_invoice', number: 'A'+index, partyName: 'QA' })),
    { id: 'sale', type: 'sale_invoice', number: 'QA', partyName: 'Buyer' },
    { id: 'bill/a', type: 'purchase_invoice', number: 'QA', partyName: 'Vendor' },
    { id: 'payment', type: 'payment_in', number: 'QA' },
    { id: 'legacy', type: 'sale_invoice', partyName: undefined, number: undefined },
  ],
  parties: [{ id: 'buyer', name: 'Customer QA' }],
  items: [{ id: 'item', name: 'QA item' }],
};

test('search ranks exact invoice numbers, limits groups, and opens actual bill details', () => {
  const results = searchWorkspace('  qa  ', source);
  assert.deepEqual(results.invoices.slice(0, 2).map(result => result.href), ['/sales/sale', '/purchases/bill%2Fa']);
  assert.equal(results.invoices.length, 5);
  assert.ok(!results.invoices.some(result => result.row.id === 'payment'));
});

test('search provides focused read-only records and drops data outside the current permissions', () => {
  const results = searchWorkspace('qa', { ...source, sales: false, purchases: false });
  assert.deepEqual(results.invoices, []);
  assert.equal(results.parties[0].href, '/parties?record=buyer');
  assert.equal(results.items[0].href, '/inventory?record=item');
  const editor = searchWorkspace('qa', { ...source, partyAccess: false, editInventory: true, purchases: false });
  assert.deepEqual(editor.parties, []);
  assert.equal(editor.items[0].href, '/inventory/item');
  assert.equal(searchWorkspace('   ', source).invoices.length, 0);
  assert.deepEqual(searchWorkspace('no matching text', source), { invoices: [], parties: [], items: [] });
});
