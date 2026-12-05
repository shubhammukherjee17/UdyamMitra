import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';

const handles = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) return nextResolve(new URL(`../${specifier.slice(2)}.ts`, import.meta.url).href, context);
    return nextResolve(specifier === './vcardParser' ? new URL('lib/import/vcardParser.ts', new URL('../', import.meta.url)).href : specifier, context);
  },
});
const { parseContactsSpreadsheet } = await import('../lib/import/contactSpreadsheetParser.ts');
const { transformPartiesToExportRows } = await import('../lib/export/contactsSpreadsheet.ts');
const { generateVCard } = await import('../lib/export/vcard.ts');
const { parseVCardContent, openNativeContactPicker } = await import('../lib/import/vcardParser.ts');
const { parseItemRow } = await import('../lib/import/itemRows.ts');
const { contactKeys, contactIssue } = await import('../lib/import/identity.ts');
handles.deregister();

const party = {
  id:'contact', name:'Test Vendor', type:'vendor', phone:'+919876543210', email:'supplier@example.test',
  billingAddress:'Warehouse', shippingAddress:'Warehouse B', openingBalance:19.5, currentBalance:100,
  creditLimit:1000, creditDays:14, gstin:'27AAAAA0000A1Z5',
};

test('CSV and Excel export round-trip contact details and opening terms', async () => {
  const rows = transformPartiesToExportRows([party]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), 'Contacts');
  const files = [new File([Papa.unparse(rows)], 'contacts.csv'), new File([XLSX.write(book, { type:'buffer', bookType:'xlsx' })], 'contacts.xlsx')];
  for (const file of files) {
    const [draft] = await parseContactsSpreadsheet(file);
    for (const key of ['type','name','phone','email','billingAddress','shippingAddress','openingBalance','creditLimit','creditDays','gstin']) {
      assert.equal(draft[key], party[key], key);
    }
  }
});

test('contact preview detects malformed rows and equivalent phone numbers', async () => {
  const contacts = await parseContactsSpreadsheet(new File([
    'Party Name,Phone,Opening Balance,Email\nOne,+91 98765 43210,garbage,\n,9876543210,0,\nBroken,1234567890,10,,extra\n,,,test@example.test',
  ], 'contacts.csv'));
  assert.equal(contactIssue(contacts[0]), 'Enter a valid opening balance.');
  assert.equal(contactIssue(contacts[1]), 'Enter a contact name.');
  assert.equal(contactKeys(contacts[0])[1], contactKeys(contacts[1])[1]);
  assert.match(contacts[2].sourceIssue, /fields/i);
  assert.equal(contactIssue(contacts[3]), 'Enter a contact name.');
});

test('item rows preserve zero values and reject missing names, types, prices, and service stock', () => {
  const good = parseItemRow({ 'Item Name (Required)':'Rice', 'Type (product/service)':'product',
    'Purchase Price (₹)':'₹ 1,000.25', 'Opening Stock':'2.5', 'Low Stock Alert Limit': 0 });
  assert.equal(good.issue, '');
  assert.equal(good.item.purchasePrice, 1000.25);
  assert.equal(good.item.openingStock, 2.5);
  assert.equal(good.item.lowStockAlertLimit, 0);
  for (const row of [{ Name:'' }, { Name:'Bad', Type:'other' }, { Name:'Bad', Cost:'20abc' },
    { Name:'Bad', GST:101 }, { Name:'Bad', Type:'service', Qty:1 }]) assert.ok(parseItemRow(row).issue);
});

test('the supported contact picker uses available fields and returns preview rows', async () => {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    Object.defineProperty(globalThis, 'window', { configurable:true, value:{ ContactsManager:class {} } });
    Object.defineProperty(globalThis, 'navigator', { configurable:true, value:{ contacts:{
      async getProperties(){ return ['name','tel']; },
      async select(fields, options){
        assert.deepEqual(fields,['name','tel']);
        assert.deepEqual(options,{multiple:true});
        return [{ name:['Native Test'], tel:['9876543210'] }];
      },
    } } });
    const [draft] = await openNativeContactPicker('vendor');
    assert.deepEqual([draft.name, draft.phone, draft.type], ['Native Test','9876543210','vendor']);
  } finally {
    if (oldWindow) Object.defineProperty(globalThis,'window',oldWindow);
    else delete globalThis.window;
    if (oldNavigator) Object.defineProperty(globalThis,'navigator',oldNavigator);
    else delete globalThis.navigator;
  }
});

test('vCard round-trips the vendor role, contact channels, address and GSTIN', () => {
  const [draft] = parseVCardContent(generateVCard(party,{ tagMode:'none' }));
  for (const key of ['type','name','phone','email','billingAddress','gstin']) assert.equal(draft[key],party[key],key);
  assert.equal(draft.openingBalance,0);
});
