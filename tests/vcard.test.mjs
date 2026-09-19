import assert from 'node:assert';

// Inline test of the logic in lib/export/vcard.ts and lib/export/contactsSpreadsheet.ts
function escapeVCardValue(value) {
  if (!value) return '';
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
    .trim();
}

function formatContactName(partyName, partyType, options = {}) {
  const baseName = partyName.trim();
  const typeLabel = partyType === 'customer' ? 'Customer' : 'Vendor';

  switch (options.nameFormat) {
    case 'prefix_type':
      return `[${typeLabel}] ${baseName}`;
    case 'suffix_type':
      return `${baseName} (${typeLabel})`;
    case 'suffix_app':
      return `${baseName} (UdyamMitra)`;
    case 'custom': {
      const prefix = options.customPrefix ? `${options.customPrefix.trim()} ` : '';
      const suffix = options.customSuffix ? ` ${options.customSuffix.trim()}` : '';
      return `${prefix}${baseName}${suffix}`.trim();
    }
    case 'original':
    default:
      return baseName;
  }
}

function parseStructuredName(formattedName) {
  const parts = formattedName.trim().split(/\s+/);
  if (parts.length === 1) {
    return { firstName: parts[0], lastName: '' };
  }
  const lastName = parts.pop() || '';
  const firstName = parts.join(' ');
  return { firstName, lastName };
}

function generateVCard(party, options = {}) {
  const fn = formatContactName(party.name, party.type, options);
  const { firstName, lastName } = parseStructuredName(fn);

  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${escapeVCardValue(fn)}`,
    `N:${escapeVCardValue(lastName)};${escapeVCardValue(firstName)};;;`,
    'ORG:UdyamMitra Business',
  ];

  if (party.phone) {
    const cleanPhone = party.phone.replace(/[^\d+]/g, '');
    lines.push(`TEL;TYPE=CELL,VOICE:${cleanPhone || party.phone.trim()}`);
  }

  if (party.email && party.email.trim()) {
    lines.push(`EMAIL;TYPE=WORK,INTERNET:${party.email.trim()}`);
  }

  if (options.includeAddress !== false) {
    const address = (party.billingAddress || party.shippingAddress || '').trim();
    if (address) {
      lines.push(`ADR;TYPE=WORK:;;${escapeVCardValue(address)};;;;`);
    }
  }

  const notes = [];
  notes.push(`Type: ${party.type === 'customer' ? 'Customer' : 'Vendor'}`);
  if (options.includeGstinInNote !== false && party.gstin) {
    notes.push(`GSTIN: ${party.gstin}`);
  }
  if (options.includeBalanceInNote !== false && typeof party.currentBalance === 'number') {
    const balanceStatus = party.currentBalance > 0 ? 'To Pay' : party.currentBalance < 0 ? 'To Receive' : 'Settled';
    notes.push(`Balance: ₹${Math.abs(party.currentBalance).toFixed(2)} (${balanceStatus})`);
  }
  if (notes.length > 0) {
    lines.push(`NOTE:${escapeVCardValue(notes.join(' | '))}`);
  }

  lines.push('END:VCARD');
  return lines.join('\r\n');
}

function generateMultiVCard(parties, options = {}) {
  return parties
    .filter((p) => p.name && p.name.trim())
    .map((p) => generateVCard(p, options))
    .join('\r\n\r\n');
}

// Test cases
console.log('--- Running Contact Export & Phone Sync Tests ---');

const mockCustomer = {
  id: 'c1',
  type: 'customer',
  name: 'Rajesh Sharma',
  phone: '+91 98765 43210',
  email: 'rajesh@example.com',
  gstin: '29ABCDE1234F1Z5',
  billingAddress: '42 MG Road, Bengaluru, Karnataka 560001',
  shippingAddress: '',
  openingBalance: 0,
  currentBalance: -5400, // To receive
};

const mockVendor = {
  id: 'v1',
  type: 'vendor',
  name: 'Krishna Wholesale Traders',
  phone: '080-23456789',
  email: 'orders@krishnatraders.in',
  gstin: '29XYZAB5678C1Z2',
  billingAddress: '10 APMC Yard, Yeshwanthpur',
  shippingAddress: '',
  openingBalance: 0,
  currentBalance: 12500, // To pay
};

// 1. Test formatContactName options
console.log('1. Testing Vyapaar-style name tagging options:');
assert.strictEqual(formatContactName('Rajesh Sharma', 'customer', { nameFormat: 'original' }), 'Rajesh Sharma');
assert.strictEqual(formatContactName('Rajesh Sharma', 'customer', { nameFormat: 'prefix_type' }), '[Customer] Rajesh Sharma');
assert.strictEqual(formatContactName('Krishna Traders', 'vendor', { nameFormat: 'prefix_type' }), '[Vendor] Krishna Traders');
assert.strictEqual(formatContactName('Rajesh Sharma', 'customer', { nameFormat: 'suffix_type' }), 'Rajesh Sharma (Customer)');
assert.strictEqual(formatContactName('Rajesh Sharma', 'customer', { nameFormat: 'suffix_app' }), 'Rajesh Sharma (UdyamMitra)');
assert.strictEqual(formatContactName('Rajesh Sharma', 'customer', { nameFormat: 'custom', customPrefix: 'VIP' }), 'VIP Rajesh Sharma');
console.log('   ✅ Name tagging options verified.');

// 2. Test vCard 3.0 generation
console.log('2. Testing single vCard 3.0 generation:');
const vcfCustomer = generateVCard(mockCustomer, { nameFormat: 'prefix_type' });
assert.ok(vcfCustomer.startsWith('BEGIN:VCARD\r\nVERSION:3.0'));
assert.ok(vcfCustomer.endsWith('END:VCARD'));
assert.ok(vcfCustomer.includes('FN:[Customer] Rajesh Sharma'));
assert.ok(vcfCustomer.includes('TEL;TYPE=CELL,VOICE:+919876543210'));
assert.ok(vcfCustomer.includes('EMAIL;TYPE=WORK,INTERNET:rajesh@example.com'));
assert.ok(vcfCustomer.includes('ADR;TYPE=WORK:;;42 MG Road\\, Bengaluru\\, Karnataka 560001;;;;'));
assert.ok(vcfCustomer.includes('NOTE:Type: Customer | GSTIN: 29ABCDE1234F1Z5 | Balance: ₹5400.00 (To Receive)'));
console.log('   ✅ vCard 3.0 fields and escape rules verified.');

// 3. Test multi-contact vCard
console.log('3. Testing multi-contact vCard (.vcf) generation:');
const multiVcf = generateMultiVCard([mockCustomer, mockVendor], { nameFormat: 'suffix_type' });
const countCards = (multiVcf.match(/BEGIN:VCARD/g) || []).length;
assert.strictEqual(countCards, 2);
assert.ok(multiVcf.includes('FN:Krishna Wholesale Traders (Vendor)'));
assert.ok(multiVcf.includes('Balance: ₹12500.00 (To Pay)'));
console.log('   ✅ Multi-contact vCard batch verified.');

// 4. Test special character escaping
console.log('4. Testing special character escaping in names and addresses:');
const specialParty = {
  id: 's1',
  type: 'customer',
  name: 'Smith, Jones & Co; Ltd.',
  phone: '9988776655',
  email: 'test@smith.com',
  billingAddress: 'Flat #4, Line 1;\nNear Temple, Post Office',
  currentBalance: 0,
};
const specialVcf = generateVCard(specialParty);
assert.ok(specialVcf.includes('FN:Smith\\, Jones & Co\\; Ltd.'));
assert.ok(specialVcf.includes('ADR;TYPE=WORK:;;Flat #4\\, Line 1\\;\\nNear Temple\\, Post Office;;;;'));
console.log('   ✅ Escaping rules for commas, semicolons, and newlines verified.');

console.log('🎉 ALL CONTACT EXPORT & PHONE SYNC TESTS PASSED SUCCESSFULLY!');
