import { z } from 'zod';

export const receiptMaxBytes = 4 * 1024 * 1024;
export const receiptTypes = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export const receiptAccept = receiptTypes.join(',');
export type ReceiptType = typeof receiptTypes[number];

export type ExpenseReceipt = {
  id: string;
  name: string;
  contentType: ReceiptType;
  size: number;
  state: 'pending' | 'ready' | 'deleting';
};

const id = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
export const receiptTarget = z.object({ businessId: id, expenseId: id, receiptId: z.uuid().optional() }).strict();
export type ReceiptTarget = z.infer<typeof receiptTarget>;

function beginsWith(bytes: Uint8Array, signature: number[]) {
  return bytes.length > signature.length && signature.every((byte, index) => bytes[index] === byte);
}

export function validateReceipt(bytes: Uint8Array, name: string, declaredType: string): Pick<ExpenseReceipt, 'name' | 'contentType' | 'size'> {
  if (!bytes.length || bytes.length > receiptMaxBytes) throw new Error('Choose a receipt between 1 byte and 4 MB.');
  const contentType = beginsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]) ? 'application/pdf'
    : beginsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) ? 'image/png'
      : beginsWith(bytes, [0xff, 0xd8, 0xff]) ? 'image/jpeg' : null;
  const clean = name.normalize('NFC').trim();
  const extension = /\.([a-z]+)$/i.exec(clean)?.[1]?.toLowerCase();
  const extensionType = extension === 'pdf' ? 'application/pdf' : extension === 'png' ? 'image/png'
    : extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg' : null;
  if (!contentType || contentType !== extensionType || (declaredType && declaredType !== 'application/octet-stream' && declaredType !== contentType)) {
    throw new Error('Choose a valid PDF, JPEG, or PNG receipt.');
  }
  if (clean.length > 120 || /^\./.test(clean) || /[\\/:*?"<>|\u0000-\u001f\u007f]/u.test(clean)) {
    throw new Error('Use a receipt filename of up to 120 characters without special path characters.');
  }
  return { name: clean, contentType, size: bytes.length };
}

export function publicReceipt(attachment: ExpenseReceipt): ExpenseReceipt {
  const { id, name, contentType, size, state } = attachment;
  return { id, name, contentType, size, state };
}
