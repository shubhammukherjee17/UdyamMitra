import { create } from 'zustand';
import { Transaction } from '@/types';
import { getCollection, addDocument, updateDocument, deleteDocument } from '@/lib/firebase/firestore';
import { transactionTypesForScope, type TransactionReadScope } from '@/lib/transactions/access';
import { where } from 'firebase/firestore';
import { useMasterDataStore } from './useMasterDataStore';

interface TransactionAccess {
  businessId: string;
  scope: TransactionReadScope | null;
}

interface TransactionState {
  transactions: Transaction[];
  isLoading: boolean;
  access: TransactionAccess | null;

  setAccess: (access: TransactionAccess | null) => void;
  fetchTransactions: () => Promise<void>;

  addTransaction: (transaction: Omit<Transaction, 'id'>) => Promise<string>;
  updateTransaction: (id: string, updates: Partial<Transaction>) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
  convertPoToInvoice: (poId: string) => Promise<string>;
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

export const useTransactionStore = create<TransactionState>((set, get) => ({
  transactions: [],
  isLoading: false,
  access: null,

  setAccess: (access) => {
    if (get().access === access) return;
    set({ access, transactions: [], isLoading: Boolean(access?.scope) });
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

      if (get().access === access) set({ transactions: data, isLoading: false });
    } catch (error) {
      if (get().access !== access) return;
      console.error("Error fetching transactions:", error);
      set({ transactions: [], isLoading: false });
    }
  },

  addTransaction: async (data) => {
    const { access } = get();
    if (!access?.scope) throw new Error("No transaction access");
    const { businessId } = access;

    // Determine status from amount paid
    let status: Transaction['status'] = data.status || 'draft';
    if (data.type !== 'purchase_order' && data.type !== 'estimate') {
      if (data.amountPaid >= data.grandTotal && data.grandTotal > 0) status = 'paid';
      else if (data.amountPaid > 0) status = 'partially_paid';
      else status = 'unpaid';
    }

    const newTxData = cleanUndefined({ ...data, status });
    const docId = await addDocument(`businesses/${businessId}/transactions`, newTxData);

    // Side Effect: Adjust Stock for Sale Invoices
    if (data.type === 'sale_invoice') {
      const masterStore = useMasterDataStore.getState();
      for (const item of data.items) {
        if (get().access !== access) break;
        try {
          await masterStore.adjustStock(
            item.itemId,
            'reduce',
            item.quantity,
            'Sale Invoice',
            `Auto-deducted for Invoice ${data.number}`
          );
        } catch (e) {
          console.error(`Failed to adjust stock for item ${item.itemId}:`, e);
        }
      }
    } else if (data.type === 'purchase_invoice' && status !== 'draft') {
      const masterStore = useMasterDataStore.getState();
      for (const item of data.items) {
        if (get().access !== access) break;
        try {
          // If items don't exist yet, we only increment existing items via their ID.
          // Walk-in custom items won't trigger stock tracking unless added to master previously.
          if (item.itemId) {
            await masterStore.adjustStock(
              item.itemId,
              'add',
              item.quantity,
              'Purchase Bill',
              `Auto-added for Bill ${data.number}`
            );
          }
        } catch (e) {
          console.error(`Failed to adjust stock for purchase item ${item.itemId}:`, e);
        }
      }
    }

    const newTx = { id: docId, ...newTxData } as Transaction;
    if (get().access === access) {
      set((state) => ({ transactions: [newTx, ...state.transactions] }));
    }
    return docId;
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
  },

  convertPoToInvoice: async (poId) => {
    const { access, transactions, addTransaction, updateTransaction } = get();
    const po = transactions.find(t => t.id === poId);
    
    if (!po) throw new Error("Purchase Order not found");
    if (po.type !== 'purchase_order') throw new Error("Transaction is not a Purchase Order");

    // Clone into a draft invoice
    const newInvoiceData: Omit<Transaction, 'id'> = {
      type: 'purchase_invoice',
      number: `PI-${Date.now()}`, // Generic temp number, user can edit
      date: new Date().toISOString(),
      partyId: po.partyId,
      partyName: po.partyName,
      customerPhone: po.customerPhone,
      customerAddress: po.customerAddress,
      items: [...po.items],
      subTotal: po.subTotal,
      taxAmountTotal: po.taxAmountTotal,
      discountTotal: po.discountTotal,
      grandTotal: po.grandTotal,
      amountPaid: 0,
      status: 'draft', // Important: create as draft so stock isn't adjusted until finalized
      linkedPurchaseBillId: po.id
    };

    // Add the new invoice
    const newInvoiceId = await addTransaction(newInvoiceData);
    if (get().access !== access) return newInvoiceId;

    // Update PO status
    await updateTransaction(poId, { status: 'fully_billed' });

    return newInvoiceId;
  }
}));
