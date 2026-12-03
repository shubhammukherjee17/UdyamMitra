import { create } from 'zustand';
import { Transaction } from '@/types';
import { getCollection, addDocument, updateDocument, deleteDocument } from '@/lib/firebase/firestore';
import { transactionTypesForScope, type TransactionReadScope } from '@/lib/transactions/access';
import { where } from 'firebase/firestore';
import { useMasterDataStore } from './useMasterDataStore';
import { auth } from '@/lib/firebase/config';
import type { SaleRequest } from '@/lib/sales/invoice';
import type { PaymentRequest } from '@/lib/sales/payment';
import type { PurchaseRequest } from '@/lib/purchases/bill';

interface TransactionAccess {
  businessId: string;
  scope: TransactionReadScope | null;
}

interface TransactionState {
  transactions: Transaction[];
  transactionsReady: boolean;
  isLoading: boolean;
  access: TransactionAccess | null;

  setAccess: (access: TransactionAccess | null) => void;
  fetchTransactions: () => Promise<void>;

  addTransaction: (transaction: Omit<Transaction, 'id'>) => Promise<string>;
  saveSaleInvoice: (invoice: Omit<SaleRequest, 'businessId'>) => Promise<boolean>;
  savePurchaseBill: (bill: Omit<PurchaseRequest, 'businessId'>) => Promise<{ billId: string; alreadyBilled?: boolean } | null>;
  recordSalePayment: (payment: Omit<PaymentRequest, 'businessId'>) => Promise<boolean>;
  updateTransaction: (id: string, updates: Partial<Transaction>) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
}

// Helper to recursively remove undefined properties before sending to Firestore
const cleanUndefined = <T>(obj: T): T => {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(cleanUndefined) as unknown as T;
  return Object.entries(obj).reduce((acc, [key, val]) => {
    if (val !== undefined) {
      (acc as Record<string, unknown>)[key] = cleanUndefined(val);
    }
    return acc;
  }, {} as Record<string, unknown>) as unknown as T;
};

async function postTransaction(
  endpoint: 'sales/invoice' | 'sales/payment' | 'purchases/bill',
  input: Omit<SaleRequest, 'businessId'> | Omit<PaymentRequest, 'businessId'> | Omit<PurchaseRequest, 'businessId'>,
  access: TransactionAccess | null,
  currentAccess: () => TransactionAccess | null,
) {
  const user = auth.currentUser;
  if (!access?.scope || !user) throw new Error('Sign in and open your workspace.');
  const isCurrent = () => currentAccess() === access && auth.currentUser === user;
  const token = await user.getIdToken();
  if (!isCurrent()) return null;
  const response = await fetch(`/api/${endpoint}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...input, businessId: access.businessId }),
  });
  const body = await response.json().catch(() => null) as {
    invoice?: Transaction; payment?: Transaction; order?: Transaction; alreadyBilled?: boolean; error?: string;
  } | null;
  if (!isCurrent()) return null;
  if (endpoint === 'sales/invoice' && response.status >= 500 && !body?.error) {
    throw new Error('The invoice service is unavailable. Your form is still open. Try saving again in a moment.');
  }
  if (!response.ok || !body?.invoice || (endpoint === 'sales/payment' && !body.payment)) {
    throw new Error(body?.error ?? 'Could not save the transaction. Try again.');
  }
  return { ...body, invoice: body.invoice };
}

function mergePostedTransaction(records: Transaction[], { invoice, payment, order }: { invoice: Transaction; payment?: Transaction; order?: Transaction }) {
  const current = records.find(({ id }) => id === invoice.id);
  const revision = (row: Transaction) => row.purchaseRevision ?? row.saleRevision ?? 0;
  const latest = current && revision(current) > revision(invoice) ? current : invoice;
  const updated = [latest, ...(payment ? [payment] : []), ...(order ? [order] : [])];
  const ids = new Set(updated.map(row => row.id));
  return [...updated, ...records.filter(row => !ids.has(row.id))];
}

export const useTransactionStore = create<TransactionState>((set, get) => ({
  transactions: [],
  transactionsReady: false,
  isLoading: false,
  access: null,

  setAccess: (access) => {
    if (get().access === access) return;
    set({ access, transactions: [], transactionsReady: false, isLoading: Boolean(access?.scope) });
    if (access?.scope) void get().fetchTransactions();
  },

  fetchTransactions: async () => {
    const { access } = get();
    if (!access?.scope) return;

    set({ isLoading: true });
    try {
      const constraints = access.scope === 'owner'
        ? []
        : [where('type', 'in', transactionTypesForScope(access.scope))];
      const data = await getCollection<Transaction>(`businesses/${access.businessId}/transactions`, constraints);
      data.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

      if (get().access === access) set({ transactions: data, transactionsReady: true, isLoading: false });
    } catch (error) {
      if (get().access !== access) return;
      console.error("Error fetching transactions:", error);
      set({ transactions: [], transactionsReady: false, isLoading: false });
    }
  },

  addTransaction: async (data) => {
    const { access } = get();
    if (!access?.scope) throw new Error("No transaction access");
    const { businessId } = access;
    if (data.type === 'sale_invoice') throw new Error('Use the sales invoice form to post invoices.');
    if (data.type === 'purchase_invoice' && (data.status !== 'draft' || data.amountPaid !== 0)) {
      throw new Error('Use the purchase bill form to post bills.');
    }

    // Determine status from amount paid
    let status: Transaction['status'] = data.status || 'draft';
    if (data.type !== 'purchase_invoice' && data.type !== 'purchase_order' && data.type !== 'estimate') {
      if (data.amountPaid >= data.grandTotal && data.grandTotal > 0) status = 'paid';
      else if (data.amountPaid > 0) status = 'partially_paid';
      else status = 'unpaid';
    }

    const newTxData = cleanUndefined({ ...data, status });
    const docId = await addDocument(`businesses/${businessId}/transactions`, newTxData);

    const newTx = { id: docId, ...newTxData } as Transaction;
    if (get().access === access) {
      set((state) => ({ transactions: [newTx, ...state.transactions] }));
    }
    return docId;
  },

  saveSaleInvoice: async (input) => {
    const { access } = get();
    const posted = await postTransaction('sales/invoice', input, access, () => get().access);
    if (!posted || get().access !== access) return false;
    set((state) => ({ transactions: mergePostedTransaction(state.transactions, posted) }));
    const inventory = useMasterDataStore.getState();
    if (inventory.businessId === access?.businessId && inventory.canViewInventory) void inventory.fetchData();
    return true;
  },

  recordSalePayment: async (input) => {
    const { access } = get();
    const posted = await postTransaction('sales/payment', input, access, () => get().access);
    if (!posted || get().access !== access) return false;
    set((state) => ({ transactions: mergePostedTransaction(state.transactions, posted) }));
    return true;
  },

  savePurchaseBill: async (input) => {
    const { access } = get();
    const posted = await postTransaction('purchases/bill', input, access, () => get().access);
    if (!posted || get().access !== access) return null;
    set((state) => ({ transactions: mergePostedTransaction(state.transactions, posted) }));
    const inventory = useMasterDataStore.getState();
    if (inventory.businessId === access?.businessId && inventory.canViewInventory) void inventory.fetchData();
    return { billId: posted.invoice.id, alreadyBilled: posted.alreadyBilled };
  },

  updateTransaction: async (id, updates) => {
    const { access, transactions } = get();
    if (!access?.scope) throw new Error("No transaction access");

    const existing = transactions.find(t => t.id === id);
    if (!existing) throw new Error("Transaction not found");

    if (existing.status === 'paid' || existing.status === 'partially_paid') {
      const forbiddenKeys = ['items', 'subTotal', 'taxAmountTotal', 'discountTotal', 'grandTotal'];
      const attemptedKeys = Object.keys(updates);
      const hasForbidden = attemptedKeys.some(key => forbiddenKeys.includes(key));
      if (hasForbidden) {
        throw new Error("Cannot edit financial details of a paid or partially paid transaction.");
      }
    }

    const finalUpdates = cleanUndefined({
      ...updates,
      lastModifiedAt: new Date().toISOString()
    });

    await updateDocument(`businesses/${access.businessId}/transactions`, id, finalUpdates);

    if (get().access === access) {
      set((state) => ({
        transactions: state.transactions.map(t => t.id === id ? { ...t, ...finalUpdates } : t)
      }));
    }
  },

  deleteTransaction: async (id) => {
    const { access } = get();
    if (!access?.scope) throw new Error("No transaction access");

    await deleteDocument(`businesses/${access.businessId}/transactions`, id);

    if (get().access === access) {
      set((state) => ({ transactions: state.transactions.filter(t => t.id !== id) }));
    }
  }
}));
