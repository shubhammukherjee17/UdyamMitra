import type { Item, Party } from '@/types';
import { normalizePhoneNumber } from './vcardParser';

function nameKey(name: string) {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function contactKeys(contact: Pick<Party, 'name' | 'phone'>) {
  const phone = normalizePhoneNumber(contact.phone ?? '').replace(/^(?:\+91|91)(?=\d{10}$)/, '');
  return [`name:${nameKey(contact.name)}`, ...(phone ? [`phone:${phone}`] : [])];
}

export function itemKeys(item: Pick<Item, 'name' | 'type' | 'variant' | 'batchNumber' | 'barcode'>) {
  const identity = item.variant || item.batchNumber
    ? `${item.type}:${JSON.stringify([nameKey(item.name), nameKey(item.variant ?? ''), nameKey(item.batchNumber ?? '')])}`
    : `${item.type}:${nameKey(item.name)}`;
  return [identity, ...(item.barcode ? [`barcode:${item.barcode}`] : [])];
}

export function contactIssue(contact: Pick<Party, 'name' | 'phone' | 'email' | 'openingBalance'>) {
  if (!contact.name.trim()) return 'Enter a contact name.';
  if (contact.phone && !/^\+?\d{7,15}$/.test(normalizePhoneNumber(contact.phone))) return 'Enter a valid phone number.';
  if (contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email.trim())) return 'Enter a valid email address.';
  if (!Number.isFinite(contact.openingBalance) || Math.abs(contact.openingBalance) > 1_000_000_000) return 'Enter a valid opening balance.';
  return '';
}
