import { invoiceLine, invoiceTotals } from '@/lib/sales/invoice';
import type { ReceiptResult } from '@/lib/ai/results';

export function receiptPreview(receipt: ReceiptResult) {
  const lines = receipt.items.map(({ name, quantity, rate, taxRate }) => ({
    itemId: '', name, quantity, rate, discount: 0, taxRate: taxRate ?? 0,
  }));
  const values = lines.map(invoiceLine);
  const { subTotal, taxAmountTotal, discountTotal, grandTotal } = invoiceTotals(values);
  const items = lines.map((line, index) => ({
    ...line, netAmount: values[index].net / 100, taxAmount: values[index].tax / 100,
    totalAmount: (values[index].net + values[index].tax) / 100,
  }));
  return { items, subTotal, taxAmountTotal, discountTotal, grandTotal };
}
