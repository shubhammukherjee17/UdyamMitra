import { z } from 'zod';
import { invoiceLineInput } from '@/lib/sales/invoice';

const id = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);
export const purchaseRequest = z.object({
  businessId: id, requestId: z.uuid(), billId: id.optional(), orderId: id.optional(),
  revision: z.number().int().nonnegative().optional(),
  orderRevision: z.number().int().nonnegative().optional(),
  number: z.string().trim().min(1).max(100), date: z.iso.date(), partyId: id,
  vendorName: z.string().trim().max(200).optional(), vendorPhone: z.string().trim().max(100).optional(),
  vendorAddress: z.string().trim().max(2000).optional(),
  items: z.array(invoiceLineInput.extend({
    itemId: id.or(z.literal('')).transform((value) => value === 'walk-in' ? '' : value),
    name: z.string().trim().max(200).optional(),
    orderLineIndex: z.number().int().nonnegative().optional(),
  }).refine((line) => Boolean(line.itemId || line.name))).min(1).max(100),
  amountPaid: z.number().nonnegative().max(1_000_000_000),
}).strict();

export type PurchaseRequest = z.infer<typeof purchaseRequest>;
