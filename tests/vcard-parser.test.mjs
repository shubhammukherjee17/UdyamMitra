import assert from 'node:assert';
import {
  parseVCardContent,
  normalizePhoneNumber,
  extractNameAndTag,
  parseWebContacts
} from '../lib/import/vcardParser.ts';

console.log('--- Running Contact Import & vCard Parser Tests ---');

// 1. Test Phone Normalization
console.log('1. Testing phone number normalization:');
assert.strictEqual(normalizePhoneNumber('+91 98765 43210'), '+919876543210');
assert.strictEqual(normalizePhoneNumber('+91-98765-43210'), '+919876543210');
assert.strictEqual(normalizePhoneNumber('(987) 654-3210'), '9876543210');
assert.strictEqual(normalizePhoneNumber('09876543210'), '9876543210');
assert.strictEqual(normalizePhoneNumber('00919876543210'), '+919876543210');
console.log('   ✅ Phone normalization verified.');

// 2. Test Vyapaar Tag Extraction
console.log('2. Testing Vyapaar tag detection:');
const t1 = extractNameAndTag('[Customer] Rahul Sharma', 'vendor');
assert.strictEqual(t1.cleanName, 'Rahul Sharma');
assert.strictEqual(t1.detectedType, 'customer');

const t2 = extractNameAndTag('[Vendor] Global Logistics', 'customer');
assert.strictEqual(t2.cleanName, 'Global Logistics');
assert.strictEqual(t2.detectedType, 'vendor');

const t3 = extractNameAndTag('Pooja Enterprise (Customer)', 'vendor');
assert.strictEqual(t3.cleanName, 'Pooja Enterprise');
assert.strictEqual(t3.detectedType, 'customer');

const t4 = extractNameAndTag('Adani Ports (Vendor)', 'customer');
assert.strictEqual(t4.cleanName, 'Adani Ports');
assert.strictEqual(t4.detectedType, 'vendor');

const t5 = extractNameAndTag('Ramesh Kumar (UdyamMitra)', 'customer');
assert.strictEqual(t5.cleanName, 'Ramesh Kumar');
assert.strictEqual(t5.detectedType, 'customer');
console.log('   ✅ Tag extraction rules verified.');

// 3. Test vCard 3.0 Parsing
console.log('3. Testing vCard parsing:');
const sampleVCard = `BEGIN:VCARD
VERSION:3.0
FN:[Customer] Rajesh & Sons\\, Traders
N:Traders;Rajesh & Sons;;;
TEL;TYPE=CELL,VOICE:+91 98765 11223
EMAIL;TYPE=WORK:rajesh@sons.com
ADR;TYPE=WORK:;;Shop 4\\, MG Road;Mumbai;Maharashtra;400001;India
NOTE:GSTIN: 27AAAAA0000A1Z5 - Good credit standing
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:Vikram Steel (Vendor)
TEL;TYPE=WORK:09811223344
EMAIL:vikram@steel.co
ORG:Vikram Steel Corp
NOTE:Preferred supplier
END:VCARD`;

const parsed = parseVCardContent(sampleVCard);
assert.strictEqual(parsed.length, 2, 'Should parse 2 contacts');

const c1 = parsed[0];
assert.strictEqual(c1.name, 'Rajesh & Sons, Traders');
assert.strictEqual(c1.type, 'customer');
assert.strictEqual(c1.phone, '+919876511223');
assert.strictEqual(c1.email, 'rajesh@sons.com');
assert.strictEqual(c1.gstin, '27AAAAA0000A1Z5');
assert.ok(c1.billingAddress.includes('Shop 4, MG Road, Mumbai'));

const c2 = parsed[1];
assert.strictEqual(c2.name, 'Vikram Steel');
assert.strictEqual(c2.type, 'vendor');
assert.strictEqual(c2.phone, '9811223344');
assert.strictEqual(c2.email, 'vikram@steel.co');
console.log('   ✅ Multi-contact vCard parsing verified.');

// 4. Test Web Contacts API Parsing
console.log('4. Testing Web Contacts API parsing:');
const webContacts = [
  {
    name: ['[Customer] Anjali Verma'],
    tel: ['+91 98220 12345'],
    email: ['anjali@verma.com'],
    address: [{ addressLine: '123 Park Street', city: 'Kolkata', region: 'WB', postalCode: '700016', country: 'India' }]
  },
  {
    name: ['Apex Logistics (Vendor)'],
    tel: ['98330 54321'],
    email: ['info@apexlogistics.in']
  }
];

const parsedWeb = parseWebContacts(webContacts);
assert.strictEqual(parsedWeb.length, 2);
assert.strictEqual(parsedWeb[0].name, 'Anjali Verma');
assert.strictEqual(parsedWeb[0].type, 'customer');
assert.strictEqual(parsedWeb[0].phone, '+919822012345');
assert.strictEqual(parsedWeb[1].name, 'Apex Logistics');
assert.strictEqual(parsedWeb[1].type, 'vendor');
assert.strictEqual(parsedWeb[1].phone, '9833054321');
console.log('   ✅ Web Contacts API parsing verified.');

console.log('🎉 ALL CONTACT IMPORT & PARSER TESTS PASSED SUCCESSFULLY!');
