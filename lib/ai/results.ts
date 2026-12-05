import { z } from 'zod';

const name = z.string().trim().min(1).max(200);
const note = z.string().trim().min(1).max(2000);
const decimal = (limit: number, scale: number) => z.number().min(0).max(limit)
  .refine(value => Math.abs(value - Math.round(value * scale) / scale) < 1e-12);
const money = decimal(1_000_000_000, 100);
const quantity = decimal(1_000_000, 1_000_000);
const rate = decimal(100, 100);
const optional = <T extends z.ZodType>(schema: T) => schema.nullish().transform(value => value ?? undefined);

export const receiptResult = z.object({
  vendorName: optional(name), date: optional(z.iso.date()), number: optional(z.string().trim().min(1).max(100)),
  items: z.array(z.object({
    name, quantity: quantity.refine(value => value > 0), rate: money, taxRate: optional(rate),
  })).min(1).max(100),
});

export const itemResult = z.object({
  name, type: optional(z.enum(['product', 'service'])), description: optional(note),
  unit: optional(z.string().trim().min(1).max(30)), salePrice: optional(money), purchasePrice: optional(money),
  openingStock: optional(quantity), lowStockAlertLimit: optional(quantity), taxRate: optional(rate),
}).refine(item => item.type !== 'service' || !item.openingStock);

export const catalogResult = z.object({ items: z.array(itemResult).min(1).max(100) });
export const transactionResult = z.object({
  amount: money.refine(value => value > 0), type: z.enum(['income', 'expense']),
  category: optional(name), purpose: optional(note), people: optional(z.array(name).max(20)),
  merchant_or_source: optional(name), payment_method: optional(name), tags: optional(z.array(name).max(20)),
  mood: optional(name), is_recurring: optional(z.boolean()), priority: optional(z.enum(['low', 'medium', 'high'])),
  confidence_score: optional(z.number().min(0).max(1)),
});
const insightsList = z.array(note).max(30);
const spendingAmount = z.number().min(0);
export const insightsResult = z.object({
  breakdown: z.object({ growth: spendingAmount, lifestyle: spendingAmount, waste: spendingAmount }),
  patterns: insightsList, observations: insightsList, recommendations: insightsList,
  health_score: z.number().min(0).max(100), summary: note,
});
export const replyResult = z.object({ reply: z.string().trim().min(1).max(16_000) });

export type ReceiptResult = z.output<typeof receiptResult>;
