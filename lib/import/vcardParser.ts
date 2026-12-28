/**
 * vCard Parser & Normalizer for UdyamMitra
 * Supports RFC 2426 (vCard 3.0), vCard 2.1, and vCard 4.0
 * Features Vyapaar tag detection ([Customer], [Vendor], etc.) and phone normalization.
 */

export interface ParsedContactDraft {
  tempId: string;
  name: string;
  phone: string;
  email: string;
  type: 'customer' | 'vendor';
  gstin: string;
  billingAddress: string;
  shippingAddress: string;
  openingBalance: number;
  notes: string;
  creditLimit?: number;
  creditDays?: number;
  sourceIssue?: string;
  avatarUrl?: string;
  isDuplicate?: boolean;
  duplicateReason?: string;
  selected: boolean;
}

/**
 * Normalizes phone numbers by stripping whitespace, hyphens, brackets,
 * and normalizing international / Indian prefix (+91, 0).
 */
export function normalizePhoneNumber(raw: string): string {
  if (!raw) return '';
  // Remove non-digit and non-plus characters
  let cleaned = raw.replace(/[^\d+]/g, '');

  // If starts with 00, convert to +
  if (cleaned.startsWith('00')) {
    cleaned = '+' + cleaned.slice(2);
  }

  // Remove leading 0 if standard 10 digit Indian number
  if (cleaned.length === 11 && cleaned.startsWith('0')) {
    cleaned = cleaned.slice(1);
  }

  // If 10 digits without country code, keep as 10 digits or standard format
  return cleaned;
}

/**
 * Detects Vyapaar-style tags like [Customer], [Vendor], (Customer), (Vendor), (UdyamMitra)
 * and returns the cleaned name along with detected party type.
 */
export function extractNameAndTag(rawName: string, fallbackType: 'customer' | 'vendor' = 'customer'): {
  cleanName: string;
  detectedType: 'customer' | 'vendor';
} {
  let name = rawName.trim();
  let detectedType = fallbackType;

  // Check prefix tags like [Customer] or [Vendor]
  const prefixCustomerRegex = /^\[customer\]\s*/i;
  const prefixVendorRegex = /^\[vendor\]\s*/i;

  if (prefixCustomerRegex.test(name)) {
    detectedType = 'customer';
    name = name.replace(prefixCustomerRegex, '');
  } else if (prefixVendorRegex.test(name)) {
    detectedType = 'vendor';
    name = name.replace(prefixVendorRegex, '');
  }

  // Check suffix tags like (Customer), (Vendor), (UdyamMitra)
  const suffixCustomerRegex = /\s*\((?:customer|client|buyer)\)$/i;
  const suffixVendorRegex = /\s*\((?:vendor|supplier|seller)\)$/i;
  const suffixAppRegex = /\s*\(udyammitra\)$/i;

  if (suffixCustomerRegex.test(name)) {
    detectedType = 'customer';
    name = name.replace(suffixCustomerRegex, '');
  } else if (suffixVendorRegex.test(name)) {
    detectedType = 'vendor';
    name = name.replace(suffixVendorRegex, '');
  } else if (suffixAppRegex.test(name)) {
    name = name.replace(suffixAppRegex, '');
  }

  return {
    cleanName: name.trim() || rawName.trim(),
    detectedType
  };
}

/**
 * Unescapes RFC 2426 vCard text values (\, -> , \; -> ; \\ -> \ \n -> newline)
 */
function unescapeVCardValue(value: string): string {
  return value
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

/**
 * Parses raw vCard string content (supporting single or multi-contact files)
 */
export function parseVCardContent(
  vcfText: string,
  defaultType: 'customer' | 'vendor' = 'customer'
): ParsedContactDraft[] {
  if (!vcfText || !vcfText.trim()) return [];

  // Unfold folded lines in vCard (lines starting with space or tab continue the previous line)
  const unfolded = vcfText.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const lines = unfolded.split(/\r\n|\r|\n/);

  const contacts: ParsedContactDraft[] = [];
  let inVCard = false;
  let current: Partial<ParsedContactDraft> & { phones: string[]; emails: string[]; addresses: string[] } = {
    phones: [],
    emails: [],
    addresses: []
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].trim();
    if (!rawLine) continue;

    if (rawLine.toUpperCase() === 'BEGIN:VCARD') {
      inVCard = true;
      current = { phones: [], emails: [], addresses: [] };
      continue;
    }

    if (rawLine.toUpperCase() === 'END:VCARD') {
      if (inVCard) {
        // Finalize current contact
        const rawName = current.name || '';

        if (rawName || current.phones.length > 0 || current.emails.length > 0) {
          const { cleanName, detectedType } = extractNameAndTag(rawName, defaultType);
          const primaryPhone = current.phones[0] || '';
          const primaryEmail = current.emails[0] || '';
          const primaryAddress = current.addresses[0] || '';

          contacts.push({
            tempId: `vcard-${Date.now()}-${contacts.length}-${Math.random().toString(36).slice(2, 7)}`,
            name: cleanName,
            phone: normalizePhoneNumber(primaryPhone),
            email: primaryEmail,
            type: current.type || detectedType,
            gstin: current.gstin || '',
            billingAddress: primaryAddress,
            shippingAddress: primaryAddress,
            openingBalance: current.openingBalance || 0,
            notes: current.notes || '',
            selected: true
          });
        }
      }
      inVCard = false;
      continue;
    }

    if (!inVCard) continue;

    const colonIdx = rawLine.indexOf(':');
    if (colonIdx === -1) continue;

    const rawKey = rawLine.slice(0, colonIdx).toUpperCase();
    const rawVal = rawLine.slice(colonIdx + 1);

    // Formatted name
    if (rawKey === 'FN' || rawKey.startsWith('FN;')) {
      current.name = unescapeVCardValue(rawVal);
    } 
    // Structured name fallback if FN was not present
    else if (!current.name && (rawKey === 'N' || rawKey.startsWith('N;'))) {
      const parts = rawVal.split(';').map(p => unescapeVCardValue(p).trim()).filter(Boolean);
      // N is typically: Family;Given;Additional;Prefix;Suffix
      if (parts.length >= 2) {
        current.name = `${parts[1]} ${parts[0]}`.trim();
      } else if (parts.length === 1) {
        current.name = parts[0];
      }
    }
    // Phone
    else if (rawKey === 'TEL' || rawKey.startsWith('TEL;')) {
      const phoneVal = unescapeVCardValue(rawVal);
      if (phoneVal) {
        current.phones.push(phoneVal);
      }
    }
    // Email
    else if (rawKey === 'EMAIL' || rawKey.startsWith('EMAIL;')) {
      const emailVal = unescapeVCardValue(rawVal);
      if (emailVal) {
        current.emails.push(emailVal);
      }
    }
    // Address (ADR: ;;Street;City;State;PostalCode;Country)
    else if (rawKey === 'ADR' || rawKey.startsWith('ADR;')) {
      const adrParts = rawVal.split(';').map(p => unescapeVCardValue(p).trim()).filter(Boolean);
      const formattedAddress = adrParts.join(', ');
      if (formattedAddress) {
        current.addresses.push(formattedAddress);
      }
    }
    // Organization / Company
    else if (rawKey === 'ORG' || rawKey.startsWith('ORG;')) {
      const orgVal = unescapeVCardValue(rawVal);
      if (orgVal && !current.name) {
        current.name = orgVal;
      }
    }
    // GSTIN custom field or inside NOTE
    else if (rawKey.includes('GSTIN') || rawKey.includes('X-GSTIN')) {
      current.gstin = unescapeVCardValue(rawVal);
    }
    // Notes
    else if (rawKey === 'NOTE' || rawKey.startsWith('NOTE;')) {
      const noteVal = unescapeVCardValue(rawVal);
      current.notes = noteVal;
      const type = noteVal.match(/^Type: (Customer|Vendor)(?:\s*\||$)/i)?.[1]?.toLowerCase();
      if (type === 'customer' || type === 'vendor') current.type = type;
      // If note contains GSTIN like "GSTIN: 27AAAAA0000A1Z5"
      const gstMatch = noteVal.match(/\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1})\b/i);
      if (gstMatch && !current.gstin) {
        current.gstin = gstMatch[1].toUpperCase();
      }
    }
  }

  return contacts;
}

/**
 * Checks if the W3C Contact Picker API is available in the current browser/PWA context.
 */
type WebContact = {
  name?: string | string[];
  tel?: string | string[];
  email?: string | string[];
  icon?: (Blob | string)[];
  address?: (string | { addressLine?: string | string[]; city?: string; region?: string; postalCode?: string; country?: string })[];
};

type ContactNavigator = Navigator & {
  contacts: {
    getProperties?: () => Promise<string[]>;
    select: (properties: string[], options: { multiple: boolean }) => Promise<WebContact[]>;
  };
};

export function isNativeContactPickerSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'contacts' in navigator &&
    'ContactsManager' in window
  );
}

/**
 * Queries the native device properties supported by the current Contact Picker implementation.
 */
export async function getNativeContactProperties(): Promise<string[]> {
  if (!isNativeContactPickerSupported()) return [];
  try {
    const { contacts } = navigator as ContactNavigator;
    if (contacts.getProperties) {
      return await contacts.getProperties();
    }
  } catch (e) {
    if (process.env.NODE_ENV !== 'production') console.warn('Failed to query contact properties:', e);
  }
  return ['name', 'tel', 'email', 'address'];
}

/**
 * Triggers the OS native contact picker dialog directly with safe dynamic property resolution.
 */
export async function openNativeContactPicker(
  defaultType: 'customer' | 'vendor' = 'customer',
  multiple: boolean = true
): Promise<ParsedContactDraft[]> {
  if (!isNativeContactPickerSupported()) {
    throw new Error('Native Contact Picker API is not available on this browser/platform.');
  }

  // Determine safely supported properties to avoid TypeError on unsupported devices
  const supported = await getNativeContactProperties();
  const candidateProps = ['name', 'tel', 'email', 'address', 'icon'];
  const propsToRequest = candidateProps.filter(p => supported.length === 0 || supported.includes(p));

  const rawContacts = await (navigator as ContactNavigator).contacts.select(propsToRequest, { multiple });
  return parseWebContacts(rawContacts, defaultType);
}

/**
 * Parses native browser Contact Picker API result objects (navigator.contacts.select)
 */
export function parseWebContacts(
  rawContacts: WebContact[],
  defaultType: 'customer' | 'vendor' = 'customer'
): ParsedContactDraft[] {
  if (!Array.isArray(rawContacts)) return [];

  return rawContacts.map((contact, idx) => {
    const rawName = (Array.isArray(contact.name) ? contact.name[0] : contact.name) || '';
    const { cleanName, detectedType } = extractNameAndTag(rawName, defaultType);

    const phones: string[] = Array.isArray(contact.tel) ? contact.tel : contact.tel ? [contact.tel] : [];
    const emails: string[] = Array.isArray(contact.email) ? contact.email : contact.email ? [contact.email] : [];
    
    // Check for icon / avatar from native contact book
    let avatarUrl: string | undefined = undefined;
    if (Array.isArray(contact.icon) && contact.icon[0]) {
      const iconItem = contact.icon[0];
      if (typeof window !== 'undefined' && iconItem instanceof Blob) {
        try {
          avatarUrl = URL.createObjectURL(iconItem);
        } catch (e) {
          // ignore blob creation error
        }
      } else if (typeof iconItem === 'string') {
        avatarUrl = iconItem;
      }
    }

    let addressStr = '';
    if (Array.isArray(contact.address) && contact.address[0]) {
      const addr = contact.address[0];
      if (typeof addr === 'string') {
        addressStr = addr;
      } else if (typeof addr === 'object') {
        const parts = [
          addr.addressLine,
          addr.city,
          addr.region,
          addr.postalCode,
          addr.country
        ].filter(Boolean);
        addressStr = parts.join(', ');
      }
    }

    const primaryPhone = phones[0] || '';
    const additionalPhones = phones.slice(1).join(', ');
    const noteText = additionalPhones
      ? `Native Phone Contact. Alt phone: ${additionalPhones}`
      : 'Imported natively from Phone Contacts';

    return {
      tempId: `native-pwa-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName,
      phone: normalizePhoneNumber(primaryPhone),
      email: emails[0] || '',
      type: detectedType,
      gstin: '',
      billingAddress: addressStr,
      shippingAddress: addressStr,
      openingBalance: 0,
      notes: noteText,
      avatarUrl,
      selected: true
    };
  });
}
