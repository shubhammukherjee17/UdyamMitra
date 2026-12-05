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
