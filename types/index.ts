import { Timestamp } from 'firebase/firestore';
export * from './team';
import { BusinessRole } from './team';

export interface Business {
  id: string; // Document ID
  ownerId: string; // Auth User ID who created it
  name: string;
  tagline?: string;
  industry?: string;
  gstin: string;
  address: string;
  phone: string;
  email: string;
  upiId?: string;
  logoBase64?: string;
  signatureBase64?: string;
  createdAt: Timestamp | string;
}

export interface UserProfile {
  id: string; // Auth User ID
  name: string;
  email: string;
  phone?: string;
  currentBusinessId: string;
  businesses: { businessId: string; role: BusinessRole | 'admin' | 'staff' }[];
  plan: 'free' | 'starter' | 'professional';
  trialExpiresAt: number; // timestamp
  onboardingCompleted?: boolean;
}

export interface Party {
  id: string;
  type: 'customer' | 'vendor';
  name: string;
  gstin?: string;
  phone: string;
  email: string;
  billingAddress: string;
  shippingAddress: string;
  openingBalance: number;
  currentBalance: number;
  balanceAvailable?: boolean; // Set on ledger views based on transaction permissions.
  creditLimit?: number;
  creditDays?: number; // Payment terms: 7/15/30 days
}

export interface Item {
  id: string;
  type: 'product' | 'service';
  name: string;
  description: string;
  unit: string; // 'PCS', 'KG', 'LTR'
  purchasePrice: number;
  salePrice: number;
  salePercent?: number;
  taxRate: number; // 0, 5, 18
  openingStock: number;
  currentStock: number; 
  lowStockAlertLimit: number;
  stockByGodown?: { godownId: string; quantity: number }[];
  stockRevision?: number;
  barcode?: string;
  variant?: string;
  batchNumber?: string;
  batchExpiry?: string;
  alternateUnit?: string;
  unitsPerAlternate?: number;
}

export interface Godown {
  id: string;
  name: string;
  location?: string;
  isDefault: boolean;
}

export interface StockTransfer {
  id: string;
  date: string;
  itemId: string;
  itemName: string;
  fromGodownId: string;
  toGodownId: string;
  quantity: number;
  reason?: string;
}

export interface StockAdjustment {
  id: string;
  date: string;
  itemId: string;
  itemName: string;
  type: 'add' | 'reduce';
  quantity: number;
  reason: string;
  notes: string;
}

export interface TransactionItem {
  netAmount: number;
  itemId: string;
  name: string;
  quantity: number;
  rate: number;
  discount: number;
  taxRate: number;
  taxAmount: number;
  totalAmount: number;
  purchasePrice?: number; // Snapshot of cost at time of sale
  returnedCost?: number;
  orderLineIndex?: number;
  unit?: string;
}

export interface Transaction {
  id: string;
  type: 'sale_invoice' | 'purchase_invoice' | 'estimate' | 'payment_in' | 'payment_out' | 'purchase_order' | 'sales_credit_note' | 'purchase_debit_note';
  number: string;
  date: string; // ISO String 
  dueDate?: string;
  partyId: string;
  partyName: string;
  customerPhone?: string;
  customerAddress?: string;
  items: TransactionItem[];
  subTotal: number;
  taxAmountTotal: number;
  discountTotal: number;
  grandTotal: number;
  amountPaid: number;
  status: 'paid' | 'unpaid' | 'partially_paid' | 'draft' | 'sent' | 'partially_billed' | 'fully_billed' | 'cancelled' | 'posted';
  bankAccountId?: string | null;
  linkedPurchaseBillId?: string | null;
  orderReceivedUnits?: number[];
  linkedInvoiceId?: string | null;
  quotationStatus?: 'draft' | 'accepted' | 'converted';
  convertedInvoiceId?: string;
  sourceQuotationId?: string;
  returnOfId?: string;
  returnReason?: string;
  returnedUnits?: number[];
  returnedTotal?: number;
  recurringScheduleId?: string;
  recurringPeriod?: string;
  paymentSource?: 'at_invoice' | 'collection';
  recordedBy?: string;
  lastModifiedAt?: string; // ISO String
  saleRevision?: number;
  purchaseRevision?: number;
  editHistory?: { date: string; changes: string }[];
  // AI Enhanced Metadata
  tags?: string[];
  category?: string;
  mood?: string;
}

export interface ExpenseCategory {
  id: string;
  name: string;
  type: 'direct' | 'indirect';
}

export interface Expense {
  id: string;
  date: string;
  categoryId: string;
  categoryName: string;
  amount: number;
  partyId?: string;
  paymentMethod: string;
  notes: string;
  createdAt: number;
  isInventoryLoss?: boolean;
  lostItemId?: string;
  lostItemName?: string;
  lostQuantity?: number;
  lostGodownId?: string | null;
  receiptAttachment?: import('@/lib/expenses/receipt').ExpenseReceipt;
  recurringScheduleId?: string;
  recurringPeriod?: string;
}

export type ReportCell = string | number | null;
export type ReportColumn = { label: string; format?: 'money' | 'number' | 'percent' };
export type ReportTableData = { title: string; scope: string; columns: ReportColumn[]; rows: ReportCell[][]; notice?: string };

export interface ReportSnapshotData {
  table?: Omit<ReportTableData, 'rows'> & { rows: { cells: ReportCell[] }[] };
  sales?: number;
  cogs?: number;
  grossProfit?: number;
  operatingExpenses?: number;
  totalExpenses?: number;
  totalInventoryLoss?: number;
  netProfit?: number;
  totalReceivables?: number;
  totalPayables?: number;
  salesByParty?: { name: string; invoices: number; total: number }[];
  salesByItem?: { name: string; quantity: number; revenue: number }[];
}

export interface ReportSnapshot {
  id: string;
  businessId: string;
  type: 'pnl' | 'balance_sheet' | 'cash_flow' | 'gst' | 'sales_register' | 'purchase_register'
    | 'party_ledger' | 'receivables_aging' | 'payables_aging' | 'day_book' | 'expense_category'
    | 'tax_summary' | 'stock' | 'outstanding' | 'dead_stock' | 'sales_party' | 'sales_item';
  name: string;
  dateRange: { start: string; end: string };
  filters: { partyId?: string; itemId?: string };
  data: ReportSnapshotData; // The calculated totals and table rows at the time of saving
  createdAt: string;
  createdBy: string;
  shareId?: string;
}

export type ReportSnapshotViewData = Pick<
  ReportSnapshot, 'name' | 'type' | 'createdAt' | 'dateRange' | 'filters' | 'data'
>;
