import assert from 'node:assert';
import Papa from 'papaparse';
import { extractNameAndTag } from '../lib/import/vcardParser.ts';

console.log('--- Running Spreadsheet Contact Parser Logic Tests ---');

// Test tolerant header matching
const testRows = [
  {
    'Party Name (Required)': '[Customer] Amit Patel',
    'Party Type (customer/vendor)': 'customer',
    'Phone Number': '+91 99887 76655',
    'Email Address': 'amit@patel.com',
    'Opening Balance (₹)': '5000',
    'Billing Address': 'Ahmedabad, Gujarat'
  },
  {
    'Customer Name': 'Kavita Store (Vendor)',
    'Type': 'vendor',
    'Mobile': '9876543210',
    'Opening Balance': '12500',
    'GSTIN': '27ABCDE1234F1Z5'
  }
];

const cleanedContacts = testRows.map((row, i) => {
  const rawName = row['Party Name (Required)'] || row['Customer Name'];
  const rawType = (row['Party Type (customer/vendor)'] || row['Type'] || 'customer').toLowerCase();
  const { cleanName, detectedType } = extractNameAndTag(rawName, rawType === 'vendor' ? 'vendor' : 'customer');
  return {
    name: cleanName,
    type: detectedType,
    phone: row['Phone Number'] || row['Mobile'],
    balance: parseFloat(row['Opening Balance (₹)'] || row['Opening Balance'] || '0')
  };
});

assert.strictEqual(cleanedContacts.length, 2);
assert.strictEqual(cleanedContacts[0].name, 'Amit Patel');
assert.strictEqual(cleanedContacts[0].type, 'customer');
assert.strictEqual(cleanedContacts[0].balance, 5000);

assert.strictEqual(cleanedContacts[1].name, 'Kavita Store');
assert.strictEqual(cleanedContacts[1].type, 'vendor');
assert.strictEqual(cleanedContacts[1].balance, 12500);

console.log('✅ Spreadsheet column mapping and tag extraction logic verified.');
console.log('🎉 ALL SPREADSHEET PARSER TESTS PASSED SUCCESSFULLY!');
