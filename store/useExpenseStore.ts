import { create } from 'zustand';
import { doc, runTransaction } from 'firebase/firestore';
import type { Expense, ExpenseCategory } from '@/types';
import { getCollection } from '@/lib/firebase/firestore';
import { auth, db } from '@/lib/firebase/config';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { createRevision, workspaceRevision } from '@/lib/workspace/revision';
import type { RecordExpense } from '@/lib/expenses/request';

interface ExpenseState {
  expenses: Expense[];
  categories: ExpenseCategory[];
  isLoading: boolean;
  expensesReady: boolean;
  businessId: string | null;
  canEditCategories: boolean;
  setBusinessId: (id: string | null, canEditCategories?: boolean) => void;
  fetchData: (initializeCategories?: boolean) => Promise<void>;
  addExpense: (expense: RecordExpense, requestId: string) => Promise<boolean>;
  removeExpenses: (ids: string[]) => Promise<boolean>;
}

const expenseFetch = createRevision();
const defaultCategories: ExpenseCategory[] = [
  { id: 'default-rent', name: 'Rent', type: 'indirect' },
  { id: 'default-utilities', name: 'Utilities', type: 'indirect' },
  { id: 'default-marketing', name: 'Marketing', type: 'indirect' },
  { id: 'default-raw-materials', name: 'Raw Materials', type: 'direct' },
  { id: 'default-freight', name: 'Freight / Shipping', type: 'direct' },
  { id: 'default-inventory-loss', name: 'Inventory Loss', type: 'direct' },
];

async function sendExpenseRequest(businessId: string | null, data: object, isCurrent: () => boolean) {
  const user = auth.currentUser;
  if (!businessId || !user) throw new Error('Sign in and open a workspace.');
  const token = await user.getIdToken();
  if (!isCurrent()) return null;
  const response = await fetch('/api/expenses', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...data, businessId }),
  });
  const result = await response.json().catch(() => null) as { expense?: Expense; removedIds?: string[]; error?: string } | null;
  if (!isCurrent()) return null;
  if (!response.ok || !result) throw new Error(result?.error ?? 'Could not update expenses. Try again.');
  return result;
}

function refreshInventory(businessId: string | null) {
  const inventory = useMasterDataStore.getState();
  if (inventory.businessId === businessId && inventory.canViewInventory) void inventory.fetchData();
}

export const useExpenseStore = create<ExpenseState>((set, get) => ({
  expenses: [],
  categories: [],
  isLoading: false,
  expensesReady: false,
  businessId: null,
  canEditCategories: false,

  setBusinessId: (id, canEditCategories = false) => {
    expenseFetch.invalidate();
    set({ businessId: id, expenses: [], categories: [], isLoading: Boolean(id), expensesReady: false, canEditCategories });
  },

  fetchData: async (initializeCategories = false) => {
    const { businessId, canEditCategories } = get();
    if (!businessId) return;
    expenseFetch.invalidate();
    const isCurrent = expenseFetch.capture();
    set({ isLoading: true });
    try {
      const categoryPath = `businesses/${businessId}/expenseCategories`;
      const [expenses, saved] = await Promise.all([
        getCollection<Expense>(`businesses/${businessId}/expenses`),
        getCollection<ExpenseCategory>(categoryPath),
      ]);
      if (!isCurrent()) return;
      const categories = new Map(saved.map(row => [row.name.trim().toLowerCase(), row]));
      const missing = defaultCategories.filter(row => !categories.has(row.name.toLowerCase()));
      if (initializeCategories && canEditCategories && missing.length) {
        const created = await runTransaction(db, async tx => {
          if (!isCurrent()) return [];
          const refs = missing.map(row => doc(db, categoryPath, row.id));
          const snapshots = await Promise.all(refs.map(ref => tx.get(ref)));
          if (!isCurrent()) return [];
          return missing.map(({ id, ...data }, index) => {
            const snapshot = snapshots[index];
            if (snapshot.exists()) return { ...snapshot.data(), id } as ExpenseCategory;
            tx.set(refs[index], data);
            return { ...data, id };
          });
        });
        for (const row of created) categories.set(row.name.trim().toLowerCase(), row);
      }

      if (isCurrent()) set({
        expenses: expenses.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
        categories: [...categories.values()].sort((a, b) => a.name.localeCompare(b.name)),
        isLoading: false,
        expensesReady: true,
      });
    } catch (error) {
      if (!isCurrent()) return;
      if (process.env.NODE_ENV !== 'production') console.error('Error fetching expense data:', error);
      set({ isLoading: false, expensesReady: false });
    }
  },

  addExpense: async (input, requestId) => {
    const { businessId } = get();
    const result = await sendExpenseRequest(businessId, { action: 'record', requestId, ...input }, workspaceRevision.capture());
    if (!result) return false;
    if (!result.expense) throw new Error('The expense save could not be confirmed.');
    const expense = result.expense;
    expenseFetch.invalidate();
    set(state => ({ expenses: [expense, ...state.expenses.filter(row => row.id !== expense.id)], isLoading: false }));
    if (expense.isInventoryLoss) refreshInventory(businessId);
    return true;
  },

  removeExpenses: async (ids) => {
    const { businessId } = get();
    const result = await sendExpenseRequest(businessId, { action: 'remove', expenseIds: ids }, workspaceRevision.capture());
    if (!result) return false;
    if (!result.removedIds) throw new Error('The expense removal could not be confirmed.');
    const removed = new Set(result.removedIds);
    const hadLoss = get().expenses.some(row => removed.has(row.id) && row.isInventoryLoss);
    expenseFetch.invalidate();
    set(state => ({ expenses: state.expenses.filter(row => !removed.has(row.id)), isLoading: false }));
    if (hadLoss) refreshInventory(businessId);
    return true;
  },
}));
