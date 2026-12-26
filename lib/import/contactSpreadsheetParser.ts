/**
 * Spreadsheet (Excel / CSV) Parser & Template Generator for Contacts
 * Supports .xlsx, .xls, and .csv with tolerant column header mapping.
 */

import * as XLSX from 'xlsx';
import Papa from 'papaparse';
import { type ParsedContactDraft, normalizePhoneNumber, extractNameAndTag } from './vcardParser';

const TEMPLATE_COLUMNS = [
  'Party Name (Required)',
  'Party Type (customer/vendor)',
  'Phone Number',
  'Email Address',
  'GSTIN (Optional)',
  'Opening Balance (₹)',
  'Billing Address',
  'Shipping Address',
  'Notes'
];

const SAMPLE_ROWS = [
  [
    'Sharma Hardware & Paints',
    'vendor',
    '+91 98765 43210',
    'contact@sharmahardware.in',
    '27AAAAA0000A1Z5',
    '15000',
    'Shop 12, Main Industrial Area, Pune, Maharashtra',
    'Shop 12, Main Industrial Area, Pune, Maharashtra',
    'Primary raw materials supplier'
  ],
  [
    'Aarav Patel',
    'customer',
    '9823456789',
    'aarav.patel@gmail.com',
    '',
    '2500',
    'B-402, Lotus Heights, Ahmedabad, Gujarat',
    'B-402, Lotus Heights, Ahmedabad, Gujarat',
    'Frequent retail buyer'
  ],
  [
    'Global Steel Traders',
    'vendor',
    '9112233445',
    'sales@globalsteel.com',
    '24BBBBB1111B2Z6',
    '0',
    'Plot 45, GIDC Industrial Estate, Surat',
    'Plot 45, GIDC Industrial Estate, Surat',
    'Payment terms 15 days'
  ]
];

/**
 * Downloads a pre-formatted Excel or CSV template for contacts
 */
export function downloadContactTemplate(type: 'excel' | 'csv') {
  if (type === 'excel') {
    const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_COLUMNS, ...SAMPLE_ROWS]);
    ws['!cols'] = [
      { wch: 28 }, // Name
      { wch: 26 }, // Type
      { wch: 18 }, // Phone
      { wch: 28 }, // Email
      { wch: 20 }, // GSTIN
      { wch: 20 }, // Balance
      { wch: 45 }, // Billing
      { wch: 45 }, // Shipping
      { wch: 30 }  // Notes
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Contacts');
    XLSX.writeFile(wb, 'UdyamMitra_Contacts_Import_Template.xlsx');
  } else {
    const csvContent = [
      TEMPLATE_COLUMNS.join(','),
      ...SAMPLE_ROWS.map(row =>
        row.map(cell => `"${(cell || '').replace(/"/g, '""')}"`).join(',')
      )
    ].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', 'UdyamMitra_Contacts_Import_Template.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}

/**
 * Normalizes object keys for fuzzy header resolution
 */
function findValueByKeys(row: Record<string, unknown>, candidateKeys: string[]): unknown {
  const rowKeys = Object.keys(row);
  for (const candidate of candidateKeys) {
    const matchedKey = rowKeys.find(k => {
      const cleanK = k.toLowerCase().replace(/[^a-z0-9]/g, '');
      const cleanCandidate = candidate.toLowerCase().replace(/[^a-z0-9]/g, '');
      return cleanK === cleanCandidate || cleanK.includes(cleanCandidate);
    });
    if (matchedKey && row[matchedKey] !== undefined && row[matchedKey] !== null && String(row[matchedKey]).trim() !== '') {
      return row[matchedKey];
    }
  }
  return '';
}

/**
 * Transforms generic row records into ParsedContactDraft items
 */
function transformRowsToContacts(
  rawRows: Record<string, unknown>[],
  defaultType: 'customer' | 'vendor' = 'customer'
): ParsedContactDraft[] {
  const drafts: ParsedContactDraft[] = [];

  for (let i = 0; i < rawRows.length; i++) {
    const row = rawRows[i];

    // Find Name
    const rawName = String(
      findValueByKeys(row, ['partyname', 'customername', 'vendorname', 'contactname', 'name', 'party', 'fullname']) || ''
    ).trim();

    // Find Phone
    const rawPhone = String(
      findValueByKeys(row, ['phonenumber', 'phone', 'mobilenumber', 'mobile', 'contactno', 'tel', 'cell']) || ''
    ).trim();

    // Skip empty rows
    if (!Object.values(row).some(value => String(value ?? '').trim())) continue;

    // Find Type
    const rawType = String(
      findValueByKeys(row, ['partytype', 'type', 'category', 'role']) || ''
    ).toLowerCase();

    let detectedType: 'customer' | 'vendor' = defaultType;
    if (rawType.includes('vendor') || rawType.includes('supplier') || rawType.includes('seller')) {
      detectedType = 'vendor';
    } else if (rawType.includes('customer') || rawType.includes('client') || rawType.includes('buyer')) {
      detectedType = 'customer';
    }

    const { cleanName, detectedType: taggedType } = extractNameAndTag(rawName, detectedType);

    // Find Email
    const email = String(findValueByKeys(row, ['emailaddress', 'email', 'mail']) || '').trim();

    // Find GSTIN
    const gstin = String(findValueByKeys(row, ['gstin', 'gst', 'gstnumber', 'taxid']) || '').trim().toUpperCase();

    // Find Balance
    const rawBalance = findValueByKeys(row, ['openingbalance']);
    const fallbackBalance = row.Balance ?? row.balance ?? row.Amount ?? row.amount ?? '';
    const textBalance = String(rawBalance === '' ? fallbackBalance : rawBalance).trim().replace(/^₹\s*/, '');
    const openingBalance = !textBalance ? 0 : /^-?[\d,]+(?:\.\d+)?$/.test(textBalance) ? Number(textBalance.replaceAll(',', '')) : NaN;
    const credit = String(findValueByKeys(row, ['creditlimit'])).trim();
    const terms = String(findValueByKeys(row, ['paymenttermsdays', 'creditdays'])).trim();
    const creditLimit = /^\d+(?:\.\d+)?$/.test(credit) ? Number(credit) : undefined;
    const creditDays = /^\d+$/.test(terms) ? Number(terms) : undefined;

    // Find Addresses
    const billingAddress = String(findValueByKeys(row, ['billingaddress', 'address', 'location', 'street']) || '').trim();
    const shippingAddress = String(findValueByKeys(row, ['shippingaddress']) || billingAddress).trim();

    // Find Notes
    const notes = String(findValueByKeys(row, ['notes', 'note', 'remarks', 'remark']) || '').trim();

    drafts.push({
      tempId: `spreadsheet-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName,
      phone: normalizePhoneNumber(rawPhone),
      email,
      type: rawType ? detectedType : taggedType,
      gstin,
      billingAddress,
      shippingAddress,
      openingBalance,
      creditLimit,
      creditDays,
      notes,
      selected: true
    });
  }

  return drafts;
}

/**
 * Parses an Excel or CSV file into ParsedContactDraft items
 */
export async function parseContactsSpreadsheet(
  file: File,
  defaultType: 'customer' | 'vendor' = 'customer'
): Promise<ParsedContactDraft[]> {
  const fileName = file.name.toLowerCase();

  if (fileName.endsWith('.csv')) {
    const result = Papa.parse<Record<string, unknown>>(await file.text(), { header: true, skipEmptyLines: 'greedy' });
    if (result.errors.some(error => error.type === 'Quotes')) throw new Error('The CSV contains an unclosed or invalid quote.');
    const errors = new Map(result.errors.filter(error => error.type === 'FieldMismatch').map(error => [error.row, error.message]));
    return result.data.flatMap((row, index) => transformRowsToContacts([row], defaultType)
      .map(draft => ({ ...draft, sourceIssue: errors.get(index) })));
  }

  if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) {
    const arrayBuffer = await file.arrayBuffer();
    const workbook = XLSX.read(arrayBuffer, { type: 'array', sheets: 0 });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) return [];

    const sheet = workbook.Sheets[firstSheetName];
    const jsonData = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
    return transformRowsToContacts(jsonData, defaultType);
  }

  throw new Error('Unsupported spreadsheet format. Please upload .xlsx, .xls, or .csv');
}
