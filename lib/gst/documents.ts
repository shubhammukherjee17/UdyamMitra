import { z } from 'zod';
import { gstinSchema, gstStates, gstUnits } from '@/lib/reports/gstr1';
import { invoiceLine, invoiceTotals } from '@/lib/sales/invoice';
import { isPostedTransaction, moneyPaise } from '@/lib/parties/ledger';
import { calendarDaysBetween } from '@/lib/recurring/schedule';
import type { Transaction } from '@/types';

export const gstDocumentCollection = 'gst_documents';
export const gstKind = z.enum(['einvoice', 'eway']);
export const gstDocId = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
const addr = z.strictObject({ street: z.string().trim().min(1).max(100), city: z.string().trim().min(1).max(50),
  pin: z.string().regex(/^[1-9]\d{5}$/) });
const line = z.strictObject({ hsn: z.string().regex(/^\d{4}(?:\d{2}){0,2}$/),
  service: z.boolean(), unit: z.string().max(3) });
const state = z.string().refine(value => gstStates.has(value));
const shared = { businessId: gstDocId, invoiceId: gstDocId, kind: gstKind };
export const gstDocumentRequest = z.discriminatedUnion('action', [
  z.strictObject({ ...shared, action: z.literal('prepare'), seller: addr, buyer: addr, placeOfSupply: state, lines: z.array(line).min(1).max(100),
    vehicle: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{7,15}$/).optional(),
    distance: z.number().int().min(1).max(4000).optional() }),
  z.strictObject({ ...shared, action: z.literal('reject'), version: z.uuid(), note: z.string().trim().min(1).max(500) }),
  z.strictObject({ ...shared, action: z.literal('record'), version: z.uuid(),
    reference: z.string().trim().min(1).max(64), acknowledgement: z.string().trim().regex(/^\d{15}$/).optional(), date: z.iso.date() }),
]);
export type GstDocumentRequest = z.infer<typeof gstDocumentRequest>;
export type GstKind = z.infer<typeof gstKind>;
export type GstPreparation = Extract<GstDocumentRequest, { action: 'prepare' }>;
export type GstDocument = {
  kind: GstKind; status: 'prepared' | 'rejected' | 'recorded'; version: string; payload: Record<string, unknown>;
  input: Omit<GstPreparation, 'action' | 'businessId' | 'invoiceId' | 'kind'>;
  note?: string; outcome?: { reference: string; acknowledgement?: string; date: string };
};
export const gstStatusId = (invoiceId: string, kind: GstKind) => `${kind}-${invoiceId}`;

function checkAddress(address: GstPreparation['seller'], label: string) {
  if (!/\p{L}/u.test(address.city) || /[\x00-\x1f\x7f]/.test(address.city + address.street)) {
    throw new Error(`Enter a valid ${label} city and street address.`);
  }
}

export function gstPortalPayload(input: GstPreparation, invoice: Transaction, supplier: { gstin: string; name: string },
  customer: { gstin: string; name: string }, today: string, itemTypes: (string | undefined)[]) {
  const { kind, seller, buyer, placeOfSupply } = input;
  const invoiceDate = invoice.date?.slice(0, 10);
  const number = invoice.number?.trim();
  if (invoice.type !== 'sale_invoice' || !isPostedTransaction(invoice) ||
    !/^[A-Za-z1-9][A-Za-z0-9/-]{0,15}$/.test(number ?? '') || !z.iso.date().safeParse(invoiceDate).success || invoiceDate > today) {
    throw new Error('Choose a posted sales invoice with a valid document number and date.');
  }
  if (!gstinSchema.safeParse(supplier.gstin).success || !gstinSchema.safeParse(customer.gstin).success || supplier.gstin === customer.gstin) {
    throw new Error('Set valid, different supplier and customer GSTINs in Settings and Parties.');
  }
  for (const [name, label] of [[supplier.name, 'supplier'], [customer.name, 'customer']]) {
    if (!name || name.length < 3 || name.length > 100 || /[\x00-\x1f\x7f]/.test(name)) throw new Error(`Set the ${label} legal name in its workspace record.`);
  }
  checkAddress(seller, 'dispatch');
  checkAddress(buyer, 'destination');
  const fromState = supplier.gstin.slice(0, 2);
  const toState = customer.gstin.slice(0, 2);
  if (placeOfSupply !== toState) throw new Error('This workflow covers regular supplies with the buyer state as the place of supply.');
  if (kind === 'eway') {
    if (!input.vehicle || !input.distance) throw new Error('Enter the road vehicle number and distance.');
    if (calendarDaysBetween(invoiceDate, today) > 180) throw new Error('The invoice date exceeds the e-way bill document age limit.');
  }
  if (!invoice.items?.length || invoice.items.length !== input.lines.length) throw new Error('Enter GST classification for every invoice line.');
  const inter = fromState !== placeOfSupply;
  const amounts = invoice.items.map(invoiceLine);
  const totals = invoiceTotals(amounts);
  if (moneyPaise(invoice.subTotal) !== moneyPaise(totals.subTotal) ||
    moneyPaise(invoice.discountTotal) !== moneyPaise(totals.discountTotal) ||
    moneyPaise(invoice.taxAmountTotal) !== moneyPaise(totals.taxAmountTotal) || moneyPaise(invoice.grandTotal) !== totals.totalCents) {
    throw new Error('The stored invoice totals do not match the lines. Review the invoice before preparing a GST document.');
  }
  const lines = invoice.items.map((row, index) => {
    const classification = input.lines[index];
    const { hsn, service, unit } = classification;
    if ((itemTypes[index] === 'product' && service) || (itemTypes[index] === 'service' && !service)) {
      throw new Error(`Line ${index + 1} classification conflicts with the catalog item type.`);
    }
    if ((service && (!/^99\d{4}$/.test(hsn) || kind === 'eway')) || (!service && (!gstUnits.includes(unit) || /^99/.test(hsn)))) {
      throw new Error(`Check the HSN/SAC and unit on line ${index + 1}. E-way bills here cover goods only.`);
    }
    const precision = kind === 'eway' ? 100 : 1000;
    if (Math.abs(row.quantity * precision - Math.round(row.quantity * precision)) > 1e-7) {
      throw new Error(`Line ${index + 1} quantity exceeds the document's supported precision.`);
    }
    const { gross, discount, net, tax } = amounts[index];
    const cgst = inter ? 0 : Math.floor(tax / 2);
    const sgst = inter ? 0 : tax - cgst;
    return { row, service, hsn, unit, gross, discount, net, tax, cgst, sgst, igst: inter ? tax : 0 };
  });
  const sum = (key: 'net' | 'cgst' | 'sgst' | 'igst') => lines.reduce((total, row) => total + row[key], 0) / 100;
  const formattedDate = invoiceDate.split('-').reverse().join('/');
  if (kind === 'eway') return {
    supplyType: 'O', subSupplyType: '1', docType: 'INV', docNo: number, docDate: formattedDate,
    fromGstin: supplier.gstin, fromTrdName: supplier.name, fromAddr1: seller.street, fromPlace: seller.city, fromPincode: Number(seller.pin),
    fromStateCode: Number(fromState), actFromStateCode: Number(fromState), toGstin: customer.gstin, toTrdName: customer.name,
    toAddr1: buyer.street, toPlace: buyer.city, toPincode: Number(buyer.pin), toStateCode: Number(toState), actToStateCode: Number(toState),
    transactionType: 1, totalValue: sum('net'), cgstValue: sum('cgst'), sgstValue: sum('sgst'), igstValue: sum('igst'),
    cessValue: 0, cessNonAdvolValue: 0, otherValue: 0, totInvValue: totals.grandTotal,
    transMode: '1', transDistance: String(input.distance), vehicleNo: input.vehicle, vehicleType: 'R',
    itemList: lines.map(({ row, hsn, unit, net }) => ({
      productName: (row.name || 'Item').slice(0, 100), hsnCode: Number(hsn), quantity: row.quantity, qtyUnit: unit,
      taxableAmount: net / 100, cgstRate: inter ? 0 : row.taxRate / 2, sgstRate: inter ? 0 : row.taxRate / 2,
      igstRate: inter ? row.taxRate : 0, cessRate: 0, cessNonadvol: 0,
    })),
  };
  return {
    Version: '1.1', TranDtls: { TaxSch: 'GST', SupTyp: 'B2B', RegRev: 'N', IgstOnIntra: 'N' },
    DocDtls: { Typ: 'INV', No: number, Dt: formattedDate },
    SellerDtls: { Gstin: supplier.gstin, LglNm: supplier.name, Addr1: seller.street, Loc: seller.city, Pin: Number(seller.pin), Stcd: fromState },
    BuyerDtls: { Gstin: customer.gstin, LglNm: customer.name, Addr1: buyer.street, Loc: buyer.city, Pin: Number(buyer.pin), Stcd: toState, Pos: placeOfSupply },
    ItemList: lines.map(({ row, service, hsn, unit, gross, discount, net, tax, cgst, sgst, igst }, index) => ({
      SlNo: String(index + 1), IsServc: service ? 'Y' : 'N', PrdDesc: (row.name || 'Item').slice(0, 100), HsnCd: hsn,
      ...(!service ? { Qty: row.quantity, Unit: unit } : {}), UnitPrice: row.rate, TotAmt: gross / 100, Discount: discount / 100,
      AssAmt: net / 100, GstRt: row.taxRate, IgstAmt: igst / 100, CgstAmt: cgst / 100, SgstAmt: sgst / 100, TotItemVal: (net + tax) / 100,
    })),
    ValDtls: { AssVal: sum('net'), CgstVal: sum('cgst'), SgstVal: sum('sgst'), IgstVal: sum('igst'), TotInvVal: totals.grandTotal },
  };
}
