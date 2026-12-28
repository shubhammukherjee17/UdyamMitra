import type { Party } from '@/types';

export type VCardNameFormat = 'original' | 'prefix_type' | 'suffix_type' | 'suffix_app' | 'custom';

export interface VCardExportOptions {
  nameFormat?: VCardNameFormat;
  customPrefix?: string;
  customSuffix?: string;
  includeBalanceInNote?: boolean;
  includeGstinInNote?: boolean;
  includeAddress?: boolean;
}

/**
 * Clean & escape string values according to vCard 3.0 rules
 */
function escapeVCardValue(value?: string | null): string {
  if (!value) return '';
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
    .trim();
}

/**
 * Format the displayed contact name based on Vyapaar-style tagging preferences
 */
export function formatContactName(
  partyName: string,
  partyType: 'customer' | 'vendor',
  options: VCardExportOptions = {}
): string {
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

/**
 * Parse first and last names for structured 'N:' field
 */
function parseStructuredName(formattedName: string): { firstName: string; lastName: string } {
  const parts = formattedName.trim().split(/\s+/);
  if (parts.length === 1) {
    return { firstName: parts[0], lastName: '' };
  }
  const lastName = parts.pop() || '';
  const firstName = parts.join(' ');
  return { firstName, lastName };
}

/**
 * Generate a standard vCard 3.0 string for a single contact
 */
export function generateVCard(party: Party, options: VCardExportOptions = {}): string {
  const fn = formatContactName(party.name, party.type, options);
  const { firstName, lastName } = parseStructuredName(fn);
  const escapedFn = escapeVCardValue(fn);
  const escapedFirst = escapeVCardValue(firstName);
  const escapedLast = escapeVCardValue(lastName);

  const lines: string[] = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${escapedFn}`,
    `N:${escapedLast};${escapedFirst};;;`,
  ];

  // Organization
  lines.push('ORG:UdyamMitra Business');

  // Phone Number (Standard E.164 or cleaned numeric)
  if (party.phone) {
    const cleanPhone = party.phone.replace(/[^\d+]/g, '');
    lines.push(`TEL;TYPE=CELL,VOICE:${cleanPhone || party.phone.trim()}`);
  }

  // Email
  if (party.email && party.email.trim()) {
    lines.push(`EMAIL;TYPE=WORK,INTERNET:${party.email.trim()}`);
  }

  // Postal Address
  if (options.includeAddress !== false) {
    const address = (party.billingAddress || party.shippingAddress || '').trim();
    if (address) {
      lines.push(`ADR;TYPE=WORK:;;${escapeVCardValue(address)};;;;`);
    }
  }

  // Notes: GSTIN, Balance, Type
  const notes: string[] = [];
  notes.push(`Type: ${party.type === 'customer' ? 'Customer' : 'Vendor'}`);
  if (options.includeGstinInNote !== false && party.gstin) {
    notes.push(`GSTIN: ${party.gstin}`);
  }
  if (options.includeBalanceInNote !== false && party.balanceAvailable !== false && typeof party.currentBalance === 'number') {
    const balanceStatus = party.currentBalance > 0 ? 'To Pay' : party.currentBalance < 0 ? 'To Receive' : 'Settled';
    notes.push(`Balance: ₹${Math.abs(party.currentBalance).toFixed(2)} (${balanceStatus})`);
  }
  if (party.creditDays) {
    notes.push(`Terms: ${party.creditDays} days`);
  }

  if (notes.length > 0) {
    lines.push(`NOTE:${escapeVCardValue(notes.join(' | '))}`);
  }

  // Timestamp
  lines.push(`REV:${new Date().toISOString()}`);
  lines.push('END:VCARD');

  return lines.join('\r\n');
}

/**
 * Generate a multi-contact vCard (.vcf) containing all selected parties
 */
export function generateMultiVCard(parties: Party[], options: VCardExportOptions = {}): string {
  return parties
    .filter((p) => p.name && p.name.trim())
    .map((p) => generateVCard(p, options))
    .join('\r\n\r\n');
}

/**
 * Download a vCard file (.vcf) directly in the browser
 */
export function downloadVCardFile(filename: string, vCardContent: string): void {
  const blob = new Blob([vCardContent], { type: 'text/vcard;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.vcf') ? filename : `${filename}.vcf`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Check if the current browser environment supports the Web Share API with files
 */
export function canShareFiles(): boolean {
  if (typeof navigator === 'undefined' || !navigator.canShare || !navigator.share) {
    return false;
  }
  try {
    const testFile = new File(['test'], 'test.vcf', { type: 'text/vcard' });
    return navigator.canShare({ files: [testFile] });
  } catch {
    return false;
  }
}

/**
 * Direct phone share via Web Share API
 * Lets mobile users send contacts directly to the native Contacts app, WhatsApp, etc.
 */
export async function shareVCard(
  filename: string,
  vCardContent: string,
  title: string = 'UdyamMitra Contacts'
): Promise<boolean> {
  if (!canShareFiles()) return false;

  const validFilename = filename.endsWith('.vcf') ? filename : `${filename}.vcf`;
  const file = new File([vCardContent], validFilename, { type: 'text/vcard' });

  try {
    await navigator.share({
      files: [file],
      title,
      text: 'Exported contacts from UdyamMitra',
    });
    return true;
  } catch (error) {
    if ((error as Error).name !== 'AbortError') {
      if (process.env.NODE_ENV !== 'production') console.error('Error sharing contacts:', error);
    }
    return false;
  }
}
