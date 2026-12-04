import type { Business, Party, Transaction } from '@/types';
import { format, isValid, parseISO } from 'date-fns';
import { recordedInvoiceAmounts } from '@/lib/sales/payment';

export type InvoiceBusiness = Partial<
  Pick<Business, 'name' | 'tagline' | 'industry' | 'gstin' | 'address' | 'logoBase64' | 'upiId' | 'signatureBase64' | 'phone' | 'email'>
>;
export type InvoiceBuyer = Partial<Pick<Party, 'billingAddress' | 'phone' | 'email'>>;

const amountFormat = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const invoiceAmount = (amount: number) => amountFormat.format(amount);

function invoiceDate(value?: string) {
  const date = parseISO(value?.slice(0, 10) ?? '');
  return isValid(date) ? format(date, 'dd MMM yyyy') : '';
}

export function invoicePresentation(invoice: Transaction, business?: InvoiceBusiness | null, buyer?: InvoiceBuyer | null) {
  const name = business?.name?.trim() || 'My Business';
  const upiId = business?.upiId?.trim() ?? '';
  const upiConfigured = /^[a-z0-9._-]+@[a-z0-9.-]+$/i.test(upiId);
  let amounts: ReturnType<typeof recordedInvoiceAmounts> | null = null;
  try {
    amounts = recordedInvoiceAmounts(invoice);
  } catch {
    // Older invoices can have an unknown payment balance.
  }
  const due = amounts === null ? null : amounts.remaining / 100;
  const paid = amounts === null ? null : amounts.paid / 100;
  const canPay = invoice.type === 'sale_invoice' && (invoice.status === 'unpaid' || invoice.status === 'partially_paid') &&
    due !== null && due > 0;
  const payUrl = canPay && upiConfigured
    ? 'upi://pay?' + Object.entries({ pa: upiId, pn: name, am: due.toFixed(2), cu: 'INR', tn: `Invoice ${invoice.number}` })
      .map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&')
    : null;
  const qrValue = payUrl || `INVOICE:${invoice.number}|ISSUER:${name}|TOTAL:${invoice.grandTotal.toFixed(2)}`;
  const tagline = business?.tagline?.trim()
    || (business?.gstin?.trim() ? `GSTIN: ${business.gstin.trim()}` : '')
    || (business?.industry && business.industry !== 'other' ? `${business.industry[0].toUpperCase()}${business.industry.slice(1)}` : '');
  return {
    name, tagline, due, paid, canPay, payUrl, qrValue, upiId: upiConfigured ? upiId : null,
    buyerAddress: invoice.customerAddress?.trim() || buyer?.billingAddress?.trim() || '',
    buyerPhone: invoice.customerPhone?.trim() || buyer?.phone?.trim() || '',
    buyerEmail: buyer?.email?.trim() || '',
    date: invoiceDate(invoice.date) || 'Unavailable',
    dueDate: invoiceDate(invoice.dueDate),
    status: invoice.status.replaceAll('_', ' '),
  };
}

export function invoiceFilename(invoice: Pick<Transaction, 'number' | 'partyName'>) {
  const safe = (value: string) => value.trim().replace(/[^\p{L}\p{N}.-]+/gu, '_').replace(/^\.+/, '');
  return `${safe(invoice.number).slice(0, 80) || 'Invoice'}_${safe(invoice.partyName || '').slice(0, 80) || 'Customer'}.pdf`;
}
