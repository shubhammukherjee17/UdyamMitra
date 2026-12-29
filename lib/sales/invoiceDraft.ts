import { z } from 'zod';

const storageKey = 'udyammitra:invoice-draft:v1';
const draft = z.object({
  partyId: z.string(), customerName: z.string().optional(), customerPhone: z.string().optional(),
  customerAddress: z.string().optional(), number: z.string(), date: z.string(), dueDate: z.string(),
  items: z.array(z.object({
    itemId: z.string(), name: z.string(), quantity: z.number(), rate: z.number(), discount: z.number(),
    taxRate: z.number(), taxAmount: z.number(), totalAmount: z.number(), netAmount: z.number(),
  })).max(100),
  payment: z.enum(['', 'full', 'partial', 'credit']), amountPaid: z.number(),
});
export type InvoiceDraft = z.infer<typeof draft>;
const saved = z.object({ scope: z.string(), time: z.number(), requestId: z.uuid(), form: draft });

export function clearDraft() {
  try { sessionStorage.removeItem(storageKey); } catch { /* Storage may be unavailable. */ }
}

export function readDraft(scope: string) {
  try {
    const value = sessionStorage.getItem(storageKey);
    if (!value) return;
    const result = saved.safeParse(JSON.parse(value));
    if (!result.success || Date.now() - result.data.time > 8 * 3600000) return clearDraft();
    if (scope && result.data.scope === scope) return result.data;
  } catch { return; }
}

export function storeDraft(scope: string, requestId: string, form: InvoiceDraft) {
  if (!scope || !requestId) return false;
  try {
    // Empty numeric fields produce NaN. Do not resurrect an older valid amount.
    const value = JSON.stringify({ scope, time: Date.now(), requestId, form }, (_key, field) =>
      typeof field === 'number' && !Number.isFinite(field) ? 0 : field);
    sessionStorage.setItem(storageKey, value);
    return true;
  } catch { return false; }
}

export function invoiceReceived(payment: InvoiceDraft['payment'], partial: number, total: number) {
  if (!payment) throw new Error('Choose Paid in full, Part paid or On credit before saving.');
  if (payment === 'full') return total;
  if (payment === 'credit') return 0;
  if (!Number.isFinite(partial) || partial <= 0 || partial >= total) {
    throw new Error('For part payment, enter more than zero and less than the invoice total.');
  }
  return partial;
}
