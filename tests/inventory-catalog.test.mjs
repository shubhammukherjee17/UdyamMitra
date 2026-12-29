import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { read, utils, write } from 'xlsx';

const aliases = registerHooks({
  resolve(name, context, next) {
    if (name.startsWith('@/')) return next(new URL(`../${name.slice(2)}.ts`, import.meta.url).href, context);
    if (name === './vcardParser') return next(new URL('../lib/import/vcardParser.ts', import.meta.url).href, context);
    return next(name, context);
  },
});
const { convertStockQuantity, itemDisplayName, itemCatalogFields, lookupBarcode } = await import('../lib/inventory/catalog.ts');
const { itemCatalogColumns, itemCatalogRows, parseItemRow } = await import('../lib/import/itemRows.ts');
const { itemKeys } = await import('../lib/import/identity.ts');
const { catalogSearch, stockIssue, matchesStock } = await import('../lib/inventory/search.ts');
const { planInventoryOperation, stockAt } = await import('../lib/inventory/stock.ts');
const { planSaleStock } = await import('../lib/sales/stock.ts');
aliases.deregister();

const item = { id: 'item', name: 'Lab Tube', type: 'product', unit: 'PCS', salePrice: 2, purchasePrice: 1,
  taxRate: 18, lowStockAlertLimit: 3, openingStock: 10, currentStock: 24, description: 'Sealed packages',
  barcode: '001234500', variant: 'Blue', batchNumber: 'LOT-02', batchExpiry: '2027-01-01', alternateUnit: 'BOX', unitsPerAlternate: 12 };

test('catalog XLSX round-trip preserves text barcode, variant, batch, expiry, pack size and opening balance', () => {
  const workbook = utils.book_new();
  utils.book_append_sheet(workbook, utils.json_to_sheet(itemCatalogRows([item]), { header: itemCatalogColumns }), 'Inventory');
  const file = read(write(workbook, { type: 'buffer', bookType: 'xlsx' }));
  const [row] = utils.sheet_to_json(file.Sheets.Inventory);
  assert.equal(row.Barcode, '001234500');
  const result = parseItemRow(row);
  assert.equal(result.issue, '');
  assert.deepEqual(itemCatalogFields(result.item), itemCatalogFields(item));
  assert.equal(result.item.openingStock, 24);
  assert.equal(result.item.description, item.description);
  assert.equal(itemDisplayName(result.item), 'Lab Tube · Blue · Batch LOT-02');
  assert.deepEqual(lookupBarcode([item], ' 001234500 '), item);
  assert.match(parseItemRow({ ...row, Barcode: 1234500 }).issue, /text/);
  assert.match(parseItemRow({ ...row, 'Batch Expiry': '2027-02-30' }).issue, /expiry/);
  assert.match(parseItemRow({ ...row, 'Alternate Unit': '', 'Base Units per Alternate': 'bad value' }).issue, /conversion factor/);
  assert.notEqual(itemKeys(item)[0], itemKeys({ ...item, variant: 'Red' })[0]);
  assert.notEqual(itemKeys(item)[0], itemKeys({ ...item, batchNumber: 'LOT-03' })[0]);
  assert.equal(itemKeys(item)[1], itemKeys({ ...item, batchNumber: 'LOT-03' })[1]);
});

test('unit conversion rejects rounded-away or invalid quantities and keeps exact base units', () => {
  assert.equal(convertStockQuantity(1.25, 12), 15);
  assert.equal(convertStockQuantity(0.1, 0.1), 0.01);
  assert.throws(() => convertStockQuantity(0.000001, 0.1), /six stock decimal/);
  assert.throws(() => convertStockQuantity(-1, 12), /positive/);
  assert.throws(() => itemCatalogFields({ ...item, alternateUnit: 'PCS' }), /different alternate unit/);
  assert.throws(() => itemCatalogFields({ ...item, type: 'service' }), /stock items/);
});

test('catalog search preserves numeric barcodes, Unicode and unordered variant and batch terms', () => {
  const rows = Array.from({ length: 1200 }, (_, i) => ({ ...item, id: String(i), barcode: '000' + i,
    name: i % 2 ? 'चाय Café 🛒' : 'Rice', variant: i % 3 ? 'Red' : 'Green' }));
  const find = catalogSearch(rows);
  assert.deepEqual(find('  LOT-02   green  CAFE\u0301  '), rows.filter((_, i) => i % 2 && !(i % 3)));
  assert.deepEqual(find('🛒 चाय'), rows.filter((_, i) => i % 2));
  assert.deepEqual(find('0001199'), [rows.at(-1)]);
  assert.deepEqual(find('nothing-here'), []);
  assert.deepEqual(find('ri'), rows.filter((_, i) => !(i % 2)));
});

test('stock views distinguish invalid counts, missing locations, services, thresholds and expiration', () => {
  const locations = new Map([['north', 'North']]);
  const visible = (changes, view) => matchesStock({ ...item, ...changes }, view, '2027-01-02', locations);
  assert.equal(visible({ currentStock: 3 }, 'low'), true);
  assert.equal(visible({ currentStock: 0, type: 'service' }, 'empty'), false);
  assert.equal(visible({}, 'expired'), true);
  assert.equal(visible({ currentStock: -1 }, 'check'), true);
  assert.equal(visible({ stockByGodown: [{ godownId: 'north', quantity: 25 }] }, 'check'), true);
  assert.equal(visible({ stockByGodown: [{ godownId: 'deleted', quantity: 2 }] }, 'check'), true);
  assert.equal(stockIssue(item, locations), '');
});

test('fractional transfers, sales and returns conserve base units and use only active locations', () => {
  let product = { ...item, currentStock: 0.6, stockByGodown: [{ godownId: 'north', quantity: 0.3 },
    { godownId: 'south', quantity: 0.2 }] };
  for (let i = 0; i < 200; i++) {
    const transfer = { kind: 'transfer', fromGodownId: i % 2 ? 'south' : 'north',
      toGodownId: i % 2 ? 'north' : 'south', quantity: 0.123456 };
    product = { ...product, ...planInventoryOperation(product, transfer) };
  }
  assert.equal(stockAt(product, 'north'), 0.3);
  assert.equal(stockAt(product, ''), 0.1);
  assert.throws(() => planSaleStock(product, [], 400001, ['north']), /Not enough/);
  const sold = planSaleStock(product, [], 550000, ['north', 'south']);
  assert.equal(sold.item.currentStock, 0.05);
  assert.deepEqual(sold.allocations.map(a => a.quantity), [100000, 300000, 150000]);
  const returned = planSaleStock(sold.item, sold.allocations, 0, ['north', 'south']);
  assert.equal(returned.item.currentStock, 0.6);
  assert.deepEqual(returned.item.stockByGodown, product.stockByGodown);
  assert.equal(sold.allocations.length, 3);
  assert.deepEqual(planSaleStock({ ...product, type: 'service' }, [], 0, []).moves, []);
});

test('unsupported precision, inconsistent stock and converting stocked products to services are rejected', () => {
  const adjust = { kind: 'adjust', change: { godownId: '', type: 'add', quantity: 0.0000001 } };
  assert.throws(() => planInventoryOperation(item, adjust), /six decimal/);
  assert.throws(() => planInventoryOperation(item, { kind: 'edit', details: { type: 'service' }, counts: [] }), /Clear all stock/);
  assert.throws(() => planSaleStock({ ...item, currentStock: 1, stockByGodown: [{ godownId: 'north', quantity: 2 }] },
    [], 1000000, ['north']), /inconsistent/);
});
