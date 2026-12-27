import { z } from 'zod';
import { splitLocalTax } from '@/lib/sales/invoice';
import { isPostedTransaction } from '@/lib/parties/ledger';
import type { Transaction } from '@/types';

export const gstStates = new Map([
  ['01', 'Jammu and Kashmir'], ['02', 'Himachal Pradesh'], ['03', 'Punjab'], ['04', 'Chandigarh'],
  ['05', 'Uttarakhand'], ['06', 'Haryana'], ['07', 'Delhi'], ['08', 'Rajasthan'], ['09', 'Uttar Pradesh'],
  ['10', 'Bihar'], ['11', 'Sikkim'], ['12', 'Arunachal Pradesh'], ['13', 'Nagaland'], ['14', 'Manipur'],
  ['15', 'Mizoram'], ['16', 'Tripura'], ['17', 'Meghalaya'], ['18', 'Assam'], ['19', 'West Bengal'],
  ['20', 'Jharkhand'], ['21', 'Odisha'], ['22', 'Chhattisgarh'], ['23', 'Madhya Pradesh'], ['24', 'Gujarat'],
  ['26', 'Dadra and Nagar Haveli and Daman and Diu'], ['27', 'Maharashtra'], ['29', 'Karnataka'], ['30', 'Goa'],
  ['31', 'Lakshadweep'], ['32', 'Kerala'], ['33', 'Tamil Nadu'], ['34', 'Puducherry'],
  ['35', 'Andaman and Nicobar Islands'], ['36', 'Telangana'], ['37', 'Andhra Pradesh'], ['38', 'Ladakh'],
]);

export const gstUnits = 'BAG BAL BDL BKL BOU BOX BTL BUN CAN CBM CCM CMS CTN DOZ DRM GGK GMS GRS GYD KGS KLR KME LTR MLT MTR MTS NOS OTH PAC PCS PRS QTL ROL SET SQF SQM SQY TBS TGM THD TON TUB UGS UNT YDS'.split(' ');

const gstinAlphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function normalizeGstin(input: unknown) {
  return typeof input === 'string' ? input.trim().toUpperCase() : '';
}

function validGstin(value: string) {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(value) || !gstStates.has(value.slice(0, 2))) return false;
  let sum = 0;
  for (let index = 13; index >= 0; index--) {
    const product = gstinAlphabet.indexOf(value[index]) * (index % 2 === 1 ? 2 : 1);
    sum += Math.floor(product / 36) + product % 36;
  }
  return gstinAlphabet[(36 - sum % 36) % 36] === value[14];
}

export const gstinSchema = z.string().refine(validGstin);
const stateCode = z.string().refine(code => gstStates.has(code));
const filingMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).refine(value => value >= '2024-08');
const calendarDay = z.iso.date();
const hsnCode = z.string().regex(/^\d{4}(?:\d{2}){0,2}$/);
const unitCode = z.string().refine(value => gstUnits.includes(value));
const amount = z.number().nonnegative();
const taxAmounts = z.object({ taxable: amount, igst: amount, cgst: amount, stateOrUnionTerritoryTax: amount }).strict();
const rateAmounts = taxAmounts.extend({ rate: z.number().positive().max(100) }).strict();
const invoice = z.object({
  number: z.string().regex(/^[A-Za-z0-9/-]{1,16}$/), date: calendarDay, value: amount,
  placeOfSupply: stateCode, rates: z.array(rateAmounts).min(1),
}).strict();
const summary = rateAmounts.extend({ hsn: hsnCode, unit: unitCode, quantity: z.number().positive() }).strict();
const issue = z.object({ invoiceId: z.string(), invoiceNumber: z.string(), messages: z.array(z.string()).min(1) }).strict();

// This is UdyamMitra's review format. It has no GST upload contract.
export const gstr1ReviewSchema = z.object({
  format: z.literal('udyammitra-gstr1-review-v1'), draft: z.literal(true), currency: z.literal('INR'),
  supplierGstin: gstinSchema, filingPeriod: z.string().regex(/^(0[1-9]|1[0-2])\d{4}$/),
  month: filingMonth, minimumHsnDigits: z.union([z.literal(4), z.literal(6)]),
  invoicesReviewed: z.number().int().nonnegative(), invoicesIncluded: z.number().int().nonnegative(),
  totals: taxAmounts,
  b2b: z.array(invoice.extend({ recipientGstin: gstinSchema }).strict()), b2cl: z.array(invoice),
  b2cs: z.array(rateAmounts.extend({ placeOfSupply: stateCode }).strict()),
  hsn: z.object({ b2b: z.array(summary), b2c: z.array(summary) }).strict(),
  exceptions: z.array(issue),
}).strict();

export type InvoiceGstReview = {
  placeOfSupply?: string;
  buyer?: 'registered' | 'unregistered';
  recipientGstin?: string;
  lines?: Record<number, { hsn?: string; unit?: string }>;
};

function invoiceDay(date: string) {
  const day = date?.split('T', 1)[0];
  return calendarDay.safeParse(day).success ? day : '';
}

export function gstMonthInvoices(transactions: Transaction[], month: string) {
  if (!filingMonth.safeParse(month).success) return [];
  return transactions.filter(row => {
    if (row.type !== 'sale_invoice' || !isPostedTransaction(row)) return false;
    const day = invoiceDay(row.date);
    return !day || day.startsWith(`${month}-`);
  });
}

function financialYear(day: string) {
  return Number(day.slice(0, 4)) - (day.slice(5, 7) < '04' ? 1 : 0);
}

function paise(value: number) {
  const result = Math.round(value * 100);
  return Number.isSafeInteger(result) && value >= 0 && Math.abs(value - result / 100) < 1e-8 ? result : NaN;
}

type Tax = z.infer<typeof taxAmounts>;
type Rate = Tax & { rate: number };
type Hsn = Rate & { hsn: string; unit: string; quantity: number };
const emptyTax: Tax = { taxable: 0, igst: 0, cgst: 0, stateOrUnionTerritoryTax: 0 };

function addTax<T extends Tax>(left: T, right: Tax): T {
  return { ...left, taxable: left.taxable + right.taxable, igst: left.igst + right.igst,
    cgst: left.cgst + right.cgst, stateOrUnionTerritoryTax: left.stateOrUnionTerritoryTax + right.stateOrUnionTerritoryTax };
}

function inRupees<T extends Tax>(row: T): T {
  return { ...row, taxable: row.taxable / 100, igst: row.igst / 100, cgst: row.cgst / 100,
    stateOrUnionTerritoryTax: row.stateOrUnionTerritoryTax / 100 };
}

function groupRate<T extends Rate>(map: Map<string, T>, key: string, row: T) {
  const current = map.get(key);
  map.set(key, current ? addTax(current, row) : row);
}

export function prepareGstr1Review(input: {
  supplierGstin: string; month: string; minimumHsnDigits?: 4 | 6;
  transactions: Transaction[]; review: Record<string, InvoiceGstReview>;
}) {
  const supplierGstin = normalizeGstin(input.supplierGstin);
  const { month, minimumHsnDigits } = input;
  const problems: string[] = [];
  if (!validGstin(supplierGstin)) problems.push('Enter a valid supplier GSTIN in Business Settings.');
  if (!filingMonth.safeParse(month).success) problems.push('Choose a filing month from August 2024 onward.');
  if (!minimumHsnDigits) problems.push('Choose the preceding financial year’s aggregate turnover band.');
  if (input.transactions.some(row => row.type === 'sales_credit_note' && isPostedTransaction(row) &&
    invoiceDay(row.date).startsWith(`${month}-`))) {
    problems.push('This period includes sales credit notes. Prepare their Table 9B entries in the GST portal before filing.');
  }

  const invoices = gstMonthInvoices(input.transactions, month);
  const counts = new Map<string, number>();
  for (const row of input.transactions) {
    if (row.type !== 'sale_invoice' || row.status === 'draft') continue;
    const day = invoiceDay(row.date);
    if (!day || financialYear(day) !== financialYear(month)) continue;
    const number = (row.number ?? '').trim().toUpperCase();
    counts.set(number, (counts.get(number) ?? 0) + 1);
  }

  const b2b: z.infer<typeof gstr1ReviewSchema>['b2b'] = [];
  const b2cl: z.infer<typeof invoice>[] = [];
  const b2cs = new Map<string, Rate & { placeOfSupply: string }>();
  const hsn = { b2b: new Map<string, Hsn>(), b2c: new Map<string, Hsn>() };
  const exceptions: z.infer<typeof issue>[] = [];
  let totals = emptyTax;

  for (const row of invoices) {
    const review = input.review[row.id];
    const number = (row.number ?? '').trim();
    const date = invoiceDay(row.date);
    const placeOfSupply = review?.placeOfSupply ?? '';
    const recipientGstin = normalizeGstin(review?.recipientGstin ?? '');
    const messages: string[] = [];
    if (placeOfSupply === 'outside-scope') {
      exceptions.push({ invoiceId: row.id, invoiceNumber: number || row.id, messages: ['Marked outside the regular domestic taxable scope.'] });
      continue;
    }
    if (!date) messages.push('The invoice date is invalid. Its filing month cannot be determined.');
    if (!/^[A-Za-z0-9/-]{1,16}$/.test(number)) messages.push('Use a filing invoice number of 1–16 letters, digits, slashes or hyphens.');
    else if ((counts.get(number.toUpperCase()) ?? 0) > 1) messages.push('The same invoice number appears more than once in the financial year.');
    if (!gstStates.has(placeOfSupply)) messages.push('Confirm a state or union territory for a regular domestic supply.');
    if (review?.buyer !== 'registered' && review?.buyer !== 'unregistered') messages.push('Confirm the buyer’s GST registration.');
    if (review?.buyer === 'registered' && (!validGstin(recipientGstin) || recipientGstin === supplierGstin)) {
      messages.push('Enter a valid buyer GSTIN distinct from the supplier’s GSTIN.');
    }

    const intraState = placeOfSupply === supplierGstin.slice(0, 2);
    const rates = new Map<string, Rate>();
    const lines: Hsn[] = [];
    let invoiceTax = emptyTax;
    const storedLines = row.items ?? [];
    if (!storedLines.length) messages.push('The invoice has no item lines.');
    for (const [index, line] of storedLines.entries()) {
      const metadata = review?.lines?.[index];
      const code = metadata?.hsn?.trim() ?? '';
      const unit = metadata?.unit ?? '';
      const label = `Line ${index + 1} (${line.name})`;
      if (!hsnCode.safeParse(code).success || code.length < (minimumHsnDigits ?? 4)) messages.push(`${label} needs a valid-length HSN/SAC code.`);
      if (!gstUnits.includes(unit)) messages.push(`${label} needs a GST unit code.`);
      const taxable = paise(line.netAmount);
      const tax = paise(line.taxAmount);
      const rate = line.taxRate;
      if (!Number.isFinite(rate) || rate <= 0 || rate > 100) {
        messages.push(`${label} needs review outside this draft’s regular taxable scope.`);
        continue;
      }
      if (!Number.isFinite(taxable) || !Number.isFinite(tax) || paise(line.totalAmount) !== taxable + tax ||
        !Number.isFinite(line.quantity) || line.quantity < 0.000001 || Math.abs(tax - taxable * rate / 100) > 0.50000001) {
        messages.push(`${label} has inconsistent recorded quantity or tax amounts.`);
        continue;
      }
      const { cgst, sgst } = splitLocalTax(intraState ? tax : 0);
      const amounts = { rate, taxable, igst: intraState ? 0 : tax, cgst, stateOrUnionTerritoryTax: sgst };
      groupRate(rates, String(rate), amounts);
      invoiceTax = addTax(invoiceTax, amounts);
      lines.push({ ...amounts, hsn: code, unit, quantity: line.quantity });
    }

    const gst = invoiceTax.igst + invoiceTax.cgst + invoiceTax.stateOrUnionTerritoryTax;
    const value = paise(row.grandTotal);
    if (lines.length === storedLines.length && (invoiceTax.taxable !== paise(row.subTotal) - paise(row.discountTotal) ||
      gst !== paise(row.taxAmountTotal) || value !== invoiceTax.taxable + gst)) {
      messages.push('Invoice totals do not reconcile with the saved line amounts.');
    }
    if (messages.length) {
      exceptions.push({ invoiceId: row.id, invoiceNumber: number || row.id, messages });
      continue;
    }

    const entry = { number, date, value: value / 100, placeOfSupply, rates: [...rates.values()].map(inRupees) };
    const registered = review.buyer === 'registered';
    if (registered) b2b.push({ ...entry, recipientGstin });
    else if (!intraState && value > 10_000_000) b2cl.push(entry);
    else for (const row of rates.values()) groupRate(b2cs, `${placeOfSupply}/${row.rate}`, { ...row, placeOfSupply });

    const summaries = registered ? hsn.b2b : hsn.b2c;
    for (const line of lines) {
      const key = `${line.hsn}/${line.unit}/${line.rate}`;
      const current = summaries.get(key);
      const quantity = Math.round(((current?.quantity ?? 0) + line.quantity) * 1_000_000) / 1_000_000;
      summaries.set(key, current ? { ...addTax(current, line), quantity } : { ...line, quantity });
    }
    totals = addTax(totals, invoiceTax);
  }

  if (problems.length) return { problems, exceptions, draft: null };
  const result = gstr1ReviewSchema.safeParse({
    format: 'udyammitra-gstr1-review-v1', draft: true, currency: 'INR', supplierGstin, month,
    filingPeriod: `${month.slice(5)}${month.slice(0, 4)}`, minimumHsnDigits,
    invoicesReviewed: invoices.length, invoicesIncluded: invoices.length - exceptions.length,
    totals: inRupees(totals), b2b, b2cl, b2cs: [...b2cs.values()].map(inRupees),
    hsn: { b2b: [...hsn.b2b.values()].map(inRupees), b2c: [...hsn.b2c.values()].map(inRupees) }, exceptions,
  });
  return result.success ? { problems, exceptions, draft: result.data }
    : { problems: ['The draft could not be validated. Check the invoice data.'], exceptions, draft: null };
}
