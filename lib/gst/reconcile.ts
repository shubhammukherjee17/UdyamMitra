import { z } from 'zod';
import { gstinSchema } from '@/lib/reports/gstr1';
import { isPostedTransaction, moneyPaise } from '@/lib/parties/ledger';
import { gstPeriod } from '@/lib/gst/calendar';
import type { Party, Transaction } from '@/types';

const money = z.number().nonnegative().max(1_000_000_000_000).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < 0.02);
const date = z.iso.date();
const componentTotals = z.object({
  txval: money,
  igst: money.optional(), cgst: money.optional(), sgst: money.optional(), cess: money.optional(),
  iamt: money.optional(), camt: money.optional(), samt: money.optional(), csamt: money.optional(),
});
const supplierInvoice = componentTotals.partial().extend({
  inum: z.string().trim().min(1).max(100), dt: z.string(), typ: z.string().max(20).optional(),
  items: z.array(componentTotals).min(1).max(500).optional(),
  itcavl: z.enum(['Y', 'N']).optional(), rev: z.enum(['Y', 'N']).optional(), rsn: z.string().max(500).optional(),
}).refine(value => value.txval !== undefined || !!value.items);
const supplier = z.object({ ctin: gstinSchema, inv: z.array(supplierInvoice).max(5000) });
const statement = z.object({
  gstin: gstinSchema, rtnprd: z.string().regex(/^(0[1-9]|1[0-2])20\d{2}$/),
  docdata: z.object({ b2b: z.array(supplier).max(5000).optional() }).passthrough(),
});
type Bill = { gstin: string; number: string; date: string; taxable: number; tax: number; id?: string;
  eligibility?: 'Y' | 'N'; reverseCharge?: boolean; reason?: string; specialSupply?: boolean };
type Status = 'Matched amounts' | 'Amount mismatch' | 'GST review required' | 'Books only' | 'GSTR-2B only' | 'Duplicate key';
export type ReconciliationRow = { key: string; number: string; gstin: string; date: string; status: Status;
  book?: Bill; portal?: Bill; note?: string };
const invoiceKey = (row: Bill) => JSON.stringify([row.gstin, row.number.trim().toUpperCase(), row.date]);

export function reconcileGstr2b(input: unknown, gstin: string, period: string, transactions: Transaction[], parties: Party[]) {
  if (!gstinSchema.safeParse(gstin).success || !gstPeriod.test(period)) throw new Error('Choose a month and configure a valid workspace GSTIN.');
  const wrapped = input && typeof input === 'object' && 'data' in input && input.data && typeof input.data === 'object'
    ? { gstin: 'gstin' in input ? input.gstin : undefined, rtnprd: 'fp' in input ? input.fp : undefined, ...input.data }
    : input;
  const parsed = statement.safeParse(wrapped);
  if (!parsed.success) throw new Error('Select a GSTR-2B document-details JSON containing the GSTIN, period and B2B table.');
  const { gstin: recipient, rtnprd, docdata } = parsed.data;
  if (recipient !== gstin || rtnprd !== period.slice(5) + period.slice(0, 4)) {
    throw new Error('The statement GSTIN or return period does not match this workspace and month.');
  }
  const portal: Bill[] = [];
  for (const row of docdata.b2b ?? []) {
    for (const item of row.inv) {
      const parts = /^(\d{2})-(\d{2})-(\d{4})$/.exec(item.dt);
      const normalized = parts ? `${parts[3]}-${parts[2]}-${parts[1]}` : item.dt;
      if (!date.safeParse(normalized).success) throw new Error(`GSTR-2B document ${item.inum} has an invalid date.`);
      if (portal.length >= 5000) throw new Error('This comparison supports up to 5,000 GSTR-2B B2B invoices.');
      const amounts = item.txval === undefined ? item.items! : [item];
      portal.push({ gstin: row.ctin, number: item.inum, date: normalized,
        taxable: amounts.reduce((total, line) => total + moneyPaise(line.txval), 0),
        tax: amounts.reduce((total, line) => total + moneyPaise(line.igst ?? line.iamt) +
          moneyPaise(line.cgst ?? line.camt) + moneyPaise(line.sgst ?? line.samt) + moneyPaise(line.cess ?? line.csamt), 0),
        eligibility: item.itcavl, reverseCharge: item.rev === 'Y', reason: item.rsn, specialSupply: !!item.typ && item.typ !== 'R' });
    }
  }
  const contacts = new Map(parties.map(row => [row.id, row]));
  const books: Bill[] = [];
  const exceptions: string[] = [];
  for (const row of transactions) {
    if (row.type !== 'purchase_invoice' || !isPostedTransaction(row)) continue;
    const day = row.date?.slice(0, 10) ?? '';
    const contact = contacts.get(row.partyId);
    const gstin = contact?.gstin?.trim().toUpperCase() ?? '';
    if (!date.safeParse(day).success || !row.number?.trim() || !gstinSchema.safeParse(gstin).success ||
      ![row.subTotal, row.discountTotal ?? 0, row.taxAmountTotal].every(Number.isFinite) ||
      row.subTotal < (row.discountTotal ?? 0) || row.taxAmountTotal < 0) {
      if (!day || day.startsWith(period)) exceptions.push(row.number || row.id);
      continue;
    }
    books.push({ id: row.id, gstin, number: row.number, date: day,
      taxable: moneyPaise(row.subTotal) - moneyPaise(row.discountTotal), tax: moneyPaise(row.taxAmountTotal) });
  }
  const b = Map.groupBy(books, invoiceKey);
  const p = Map.groupBy(portal, invoiceKey);
  const keys = new Set([...p.keys(), ...books.filter(row => row.date.startsWith(period)).map(invoiceKey)]);
  const rows: ReconciliationRow[] = Array.from(keys, key => {
    const [book, ...bookDuplicates] = b.get(key) ?? [];
    const [portalRow, ...portalDuplicates] = p.get(key) ?? [];
    const row = (book ?? portalRow)!;
    let status: Status;
    if (bookDuplicates.length || portalDuplicates.length) status = 'Duplicate key';
    else if (book && portalRow) {
      status = portalRow.eligibility !== 'Y' || portalRow.reverseCharge || portalRow.specialSupply ? 'GST review required'
        : book.taxable === portalRow.taxable && book.tax === portalRow.tax ? 'Matched amounts' : 'Amount mismatch';
    } else status = book ? 'Books only' : 'GSTR-2B only';
    return { key, number: row.number, date: row.date, gstin: row.gstin, status, book, portal: portalRow,
      note: portalRow?.reason || (portalRow?.reverseCharge ? 'Reverse charge' : portalRow?.specialSupply ? 'Special supply type' : undefined) };
  });
  return { rows, exceptions, otherTables: Object.keys(docdata).filter(key => key !== 'b2b') };
}
