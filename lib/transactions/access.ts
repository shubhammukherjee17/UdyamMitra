import type { Transaction } from '@/types';

export const SALES_TRANSACTION_TYPES = [
  'sale_invoice', 'estimate', 'payment_in', 'sales_credit_note',
] as const satisfies readonly Transaction['type'][];
export const PURCHASE_TRANSACTION_TYPES = [
  'purchase_invoice', 'purchase_order', 'payment_out', 'purchase_debit_note',
] as const satisfies readonly Transaction['type'][];

export type TransactionReadScope = 'owner' | 'sales' | 'purchases' | 'both';

export function getTransactionReadScope(
  isOwner: boolean,
  canViewSales: boolean,
  canViewPurchases: boolean,
): TransactionReadScope | null {
  if (isOwner) return 'owner';
  if (canViewSales && canViewPurchases) return 'both';
  if (canViewSales) return 'sales';
  if (canViewPurchases) return 'purchases';
  return null;
}

export function transactionTypesForScope(scope: Exclude<TransactionReadScope, 'owner'>) {
  if (scope === 'sales') return SALES_TRANSACTION_TYPES;
  if (scope === 'purchases') return PURCHASE_TRANSACTION_TYPES;
  return [...SALES_TRANSACTION_TYPES, ...PURCHASE_TRANSACTION_TYPES];
}
