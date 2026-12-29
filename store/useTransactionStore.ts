import { create } from 'zustand';
import { Transaction } from '@/types';
import { getCollection, getDocument, addDocument, updateDocument, deleteDocument } from '@/lib/firebase/firestore';
import { transactionTypesForScope, type TransactionReadScope } from '@/lib/transactions/access';
import { where } from 'firebase/firestore';
import { useMasterDataStore } from './useMasterDataStore';
import { auth } from '@/lib/firebase/config';
import type { QuotationRequest, SaleRequest } from '@/lib/sales/invoice';
import type { PaymentRequest } from '@/lib/sales/payment';
import type { PurchaseRequest } from '@/lib/purchases/bill';
import { isReturnNote, type ReturnRequest } from '@/lib/transactions/returns';

interface TransactionAccess {
  businessId: string;
  scope: TransactionReadScope | null;
}

type QuoteInput<T = QuotationRequest> = T extends QuotationRequest ? Omit<T, 'businessId'> : never;

interface TransactionState {
  transactions: Transaction[];
  transactionsReady: boolean;
  isLoading: boolean;
  access: TransactionAccess | null;

  setAccess: (access: TransactionAccess | null) => void;
  fetchTransactions: () => Promise<void>;
  loadPurchase: (id: string, order?: boolean) => Promise<void>;
  loadInvoice: (id: string) => Promise<void>;
  request: symbol | null;

  addTransaction: (transaction: Omit<Transaction, 'id'>) => Promise<string>;
  saveSaleInvoice: (invoice: Omit<SaleRequest, 'businessId'>) => Promise<string | null>;
  saveQuotation: (input: QuoteInput) => Promise<{ quotation: Transaction; invoice?: Transaction } | null>;
  savePurchaseBill: (bill: Omit<PurchaseRequest, 'businessId'>) => Promise<{ billId: string; alreadyBilled?: boolean } | null>;
  recordPurchasePayment: (payment: Omit<PaymentRequest, 'businessId'>) => Promise<boolean>;
  recordSalePayment: (payment: Omit<PaymentRequest, 'businessId'>) => Promise<boolean>;
  postReturn: (input: Omit<ReturnRequest, 'businessId'>) => Promise<Transaction | null>;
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
  endpoint: 'purchases/payment' | 'sales/invoice' | 'sales/payment' | 'purchases/bill' | 'sales/quotation' | 'transactions/return',
  input: Omit<SaleRequest, 'businessId'> | Omit<PaymentRequest, 'businessId'> | Omit<PurchaseRequest, 'businessId'> | Omit<ReturnRequest, 'businessId'> | QuoteInput,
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
    invoice?: Transaction; payment?: Transaction; order?: Transaction; quotation?: Transaction; note?: Transaction;
    alreadyBilled?: boolean; error?: string;
  } | null;
  if (!isCurrent()) return null;
  if (endpoint === 'sales/invoice' && response.status >= 500 && !body?.error) {
    throw new Error('The invoice service is unavailable. Your form is still open. Try saving again in a moment.');
  }
  if (!response.ok || !body ||
      (endpoint === 'sales/quotation' ? !body.quotation : !body.invoice) ||
      (endpoint.endsWith('/payment') && !body.payment) || (endpoint === 'transactions/return' && !body.note)) {
    throw new Error(body?.error ?? 'Could not save the transaction. Try again.');
  }
  return body;
}

function mergePostedTransaction(records: Transaction[], { invoice, payment, order, note }: {
  invoice?: Transaction; payment?: Transaction; order?: Transaction; note?: Transaction;
}) {
  if (!invoice) return records;
  const revision = (row: Transaction) => row.purchaseRevision ?? row.saleRevision ?? 0;
  const latest = (posted: Transaction) => {
    const current = records.find(({ id }) => id === posted.id);
    return current && revision(current) > revision(posted) ? current : posted;
  };
  const updated = [latest(invoice), ...(payment ? [payment] : []), ...(order ? [latest(order)] : []), ...(note ? [note] : [])];
  const ids = new Set(updated.map(row => row.id));
  return [...updated, ...records.filter(row => !ids.has(row.id))];
}

export const useTransactionStore = create<TransactionState>((set, get) => ({
  transactions: [],
  transactionsReady: false,
  isLoading: false,
  access: null,
  request: null,

  setAccess: (access) => {
    if (get().access === access) return;
    set({ access, transactions: [], transactionsReady: false, isLoading: false, request: null });
  },

  loadPurchase: async (id, order = false) => {
    const { access, transactionsReady } = get();
    if (!access?.scope || access.scope === 'sales' || transactionsReady || !id || id.includes('/')) return;
    const request = Symbol();
    set({ request, isLoading: true, transactions: [] });
    const path = `businesses/${access.businessId}/transactions`;
    try {
      const [record, related] = await Promise.all([
        getDocument<Transaction>(path, id),
        getCollection<Transaction>(path, [
          where('type', '==', order ? 'purchase_invoice' : 'purchase_debit_note'),
          where(order ? 'linkedPurchaseBillId' : 'returnOfId', '==', id),
        ]),
      ]);
      const linked = !order && record?.type === 'purchase_invoice' && record.linkedPurchaseBillId;
      const parent = linked ? await getDocument<Transaction>(path, linked) : null;
      if (get().request === request) set({
        transactions: record?.type === (order ? 'purchase_order' : 'purchase_invoice')
          ? [{ ...record, id }, ...related, ...(parent?.type === 'purchase_order' ? [parent] : [])] : [],
        isLoading: false, request: null,
      });
    } catch (error) {
      if (get().request !== request) return;
      if (process.env.NODE_ENV !== 'production') console.error('Purchase lookup failed', error);
      set({ isLoading: false, request: null });
    }
  },

  loadInvoice: async (id) => {
    const { access, transactionsReady } = get();
    if (!access?.scope || access.scope === 'purchases' || transactionsReady || !id || id.includes('/')) return;
    const request = Symbol();
    set({ request, isLoading: true, transactions: [] });
    const path = `businesses/${access.businessId}/transactions`;
    try {
      const [invoice, notes] = await Promise.all([
        getDocument<Transaction>(path, id),
        getCollection<Transaction>(path, [where('type', '==', 'sales_credit_note'), where('returnOfId', '==', id)]),
      ]);
      if (get().request === request) set({
        transactions: invoice?.type === 'sale_invoice' ? [{ ...invoice, id }, ...notes] : [],
        isLoading: false, request: null,
      });
    } catch (error) {
      if (get().request !== request) return;
      if (process.env.NODE_ENV !== 'production') console.error('Invoice lookup failed', error);
      set({ isLoading: false, request: null });
    }
  },

  fetchTransactions: async () => {
    const { access } = get();
    if (!access?.scope) return;

    const request = Symbol();
    set({ request, isLoading: true });
    try {
      const constraints = access.scope === 'owner'
        ? []
        : [where('type', 'in', transactionTypesForScope(access.scope))];
      const data = await getCollection<Transaction>(`businesses/${access.businessId}/transactions`, constraints);
      data.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

      if (get().request === request) set({ transactions: data, transactionsReady: true, isLoading: false, request: null });
    } catch (error) {
      if (get().request !== request) return;
      if (process.env.NODE_ENV !== 'production') console.error("Error fetching transactions:", error);
      set({ transactionsReady: false, isLoading: false, request: null });
    }
  },

  addTransaction: async (data) => {
    const { access } = get();
    if (!access?.scope) throw new Error("No transaction access");
    const { businessId } = access;
    if (data.type === 'sale_invoice') throw new Error('Use the sales invoice form to post invoices.');
    if (isReturnNote(data)) throw new Error('Post the return from its original invoice or bill.');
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
    if (!posted?.invoice || get().access !== access) return null;
    set((state) => ({ transactions: mergePostedTransaction(state.transactions, posted) }));
    const inventory = useMasterDataStore.getState();
    if (inventory.businessId === access?.businessId && inventory.canViewInventory) void inventory.fetchData();
    return posted.invoice.id;
  },

  saveQuotation: async (input) => {
    const { access } = get();
    const posted = await postTransaction('sales/quotation', input, access, () => get().access);
    const quotation = posted?.quotation;
    if (!quotation || get().access !== access) return null;
    const invoice = posted.invoice;
    if (input.action === 'convert' && !invoice) throw new Error('Could not load the converted invoice. Try again.');
    const stages = { draft: 0, accepted: 1, converted: 2 };
    set(({ transactions }) => {
      const current = transactions.find(row => row.id === quotation.id);
      const latest = current?.quotationStatus && quotation.quotationStatus &&
        stages[current.quotationStatus] > stages[quotation.quotationStatus] ? current : quotation;
      return { transactions: mergePostedTransaction([latest, ...transactions.filter(row => row.id !== quotation.id)], posted) };
    });
    if (invoice) {
      const inventory = useMasterDataStore.getState();
      if (inventory.businessId === access?.businessId && inventory.canViewInventory) void inventory.fetchData();
    }
    return { quotation, invoice };
  },

  recordPurchasePayment: async (input) => {
    const { access } = get();
    const posted = await postTransaction('purchases/payment', input, access, () => get().access);
    if (!posted || get().access !== access) return false;
    set(state => ({ transactions: mergePostedTransaction(state.transactions, posted) }));
    return true;
  },

  recordSalePayment: async (input) => {
    const { access } = get();
    const posted = await postTransaction('sales/payment', input, access, () => get().access);
    if (!posted || get().access !== access) return false;
    set((state) => ({ transactions: mergePostedTransaction(state.transactions, posted) }));
    return true;
  },

  postReturn: async (input) => {
    const { access } = get();
    const posted = await postTransaction('transactions/return', input, access, () => get().access);
    if (!posted?.note || get().access !== access) return null;
    set((state) => ({ transactions: mergePostedTransaction(state.transactions, posted) }));
    const inventory = useMasterDataStore.getState();
    if (inventory.businessId === access?.businessId && inventory.canViewInventory) void inventory.fetchData();
    return posted.note;
  },

  savePurchaseBill: async (input) => {
    const { access } = get();
    const posted = await postTransaction('purchases/bill', input, access, () => get().access);
    if (!posted?.invoice || get().access !== access) return null;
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
