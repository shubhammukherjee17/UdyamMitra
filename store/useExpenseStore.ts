import { create } from 'zustand';
import { Expense, ExpenseCategory } from '@/types';
import { getCollection, addDocument, updateDocument, deleteDocument } from '@/lib/firebase/firestore';
import { useMasterDataStore } from '@/store/useMasterDataStore';

interface ExpenseState {
  expenses: Expense[];
  categories: ExpenseCategory[];
  isLoading: boolean;
  businessId: string | null;

  setBusinessId: (id: string | null) => void;
  fetchData: () => Promise<void>;

  addExpense: (expense: Omit<Expense, 'id' | 'createdAt'>) => Promise<string>;
  updateExpense: (id: string, updates: Partial<Expense>) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;
  clearAllExpenses: () => Promise<void>;

  addCategory: (category: Omit<ExpenseCategory, 'id'>) => Promise<string>;
}

export const useExpenseStore = create<ExpenseState>((set, get) => ({
  expenses: [],
  categories: [],
  isLoading: false,
  businessId: null,

  setBusinessId: (id) => {
    set({ businessId: id });
    if (id) {
      get().fetchData();
    } else {
      set({ expenses: [], categories: [] });
    }
  },

  fetchData: async () => {
    const { businessId } = get();
    if (!businessId) return;

    if (get().isLoading) return;

    set({ isLoading: true });
    try {
      const [expensesData, categoriesData] = await Promise.all([
        getCollection<Expense>(`businesses/${businessId}/expenses`),
        getCollection<ExpenseCategory>(`businesses/${businessId}/expenseCategories`)
      ]);

      const uniqueNames = new Set<string>();
      const duplicateIds: string[] = [];
      const validCategories: ExpenseCategory[] = [];

      categoriesData.forEach(cat => {
        const lowerName = cat.name.toLowerCase();
        if (uniqueNames.has(lowerName)) {
          duplicateIds.push(cat.id);
        } else {
          uniqueNames.add(lowerName);
          validCategories.push(cat);
        }
      });

      // Async cleanup of duplicates
      duplicateIds.forEach(id => {
        deleteDocument(`businesses/${businessId}/expenseCategories`, id).catch(console.error);
      });

      const defaultCategories = [
        { name: 'Rent', type: 'indirect' as const },
        { name: 'Utilities', type: 'indirect' as const },
        { name: 'Marketing', type: 'indirect' as const },
        { name: 'Raw Materials', type: 'direct' as const },
        { name: 'Freight / Shipping', type: 'direct' as const },
        { name: 'Inventory Loss', type: 'direct' as const }
      ];

      for (const defCat of defaultCategories) {
        if (!uniqueNames.has(defCat.name.toLowerCase())) {
          const docId = await addDocument(`businesses/${businessId}/expenseCategories`, defCat);
          validCategories.push({ id: docId, ...defCat } as ExpenseCategory);
          uniqueNames.add(defCat.name.toLowerCase());
        }
      }

      validCategories.sort((a, b) => a.name.localeCompare(b.name));
      expensesData.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

      set({ expenses: expensesData, categories: validCategories, isLoading: false });
    } catch (error) {
      console.error("Error fetching expense data:", error);
      set({ isLoading: false });
    }
  },

  addExpense: async (data) => {
    const { businessId, expenses } = get();
    if (!businessId) throw new Error("No business selected");

    const newExpenseData = { ...data, createdAt: Date.now() };

    // Handle Inventory Loss stock deduction
    if (newExpenseData.isInventoryLoss && newExpenseData.lostItemId && newExpenseData.lostQuantity) {
      const items = useMasterDataStore.getState().items;
      const targetItem = items.find(i => i.id === newExpenseData.lostItemId);
      if (targetItem) {
        if (targetItem.currentStock < newExpenseData.lostQuantity) {
           throw new Error("Insufficient stock to log this inventory loss.");
        }
        const newStock = targetItem.currentStock - newExpenseData.lostQuantity;
        await useMasterDataStore.getState().updateItem(targetItem.id, { currentStock: newStock });
      }
    }

    const docId = await addDocument(`businesses/${businessId}/expenses`, newExpenseData);

    const newExpense = { id: docId, ...newExpenseData } as Expense;
    set({ expenses: [newExpense, ...expenses] });
    return docId;
  },

  updateExpense: async (id, updates) => {
    const { businessId, expenses } = get();
    if (!businessId) throw new Error("No business selected");

    await updateDocument(`businesses/${businessId}/expenses`, id, updates);

    set({
      expenses: expenses.map(e => e.id === id ? { ...e, ...updates } : e)
    });
  },

  deleteExpense: async (id) => {
    const { businessId, expenses } = get();
    if (!businessId) throw new Error("No business selected");
    const expenseToDelete = expenses.find(e => e.id === id);

    // Revert stock if it was an inventory loss
    if (expenseToDelete?.isInventoryLoss && expenseToDelete.lostItemId && expenseToDelete.lostQuantity) {
      const items = useMasterDataStore.getState().items;
      const targetItem = items.find(i => i.id === expenseToDelete.lostItemId);
      if (targetItem) {
        const newStock = targetItem.currentStock + expenseToDelete.lostQuantity;
        await useMasterDataStore.getState().updateItem(targetItem.id, { currentStock: newStock });
      }
    }

    await deleteDocument(`businesses/${businessId}/expenses`, id);

    set({
      expenses: expenses.filter(e => e.id !== id)
    });
  },

  clearAllExpenses: async () => {
    const { businessId, expenses } = get();
    if (!businessId) throw new Error("No business selected");

    const items = useMasterDataStore.getState().items;

    for (const exp of expenses) {
      if (exp.isInventoryLoss && exp.lostItemId && exp.lostQuantity) {
        const targetItem = items.find(i => i.id === exp.lostItemId);
        if (targetItem) {
          const newStock = targetItem.currentStock + exp.lostQuantity;
          await useMasterDataStore.getState().updateItem(targetItem.id, { currentStock: newStock });
        }
      }
      await deleteDocument(`businesses/${businessId}/expenses`, exp.id);
    }

    set({ expenses: [] });
  },

  addCategory: async (data) => {
    const { businessId, categories } = get();
    if (!businessId) throw new Error("No business selected");

    const docId = await addDocument(`businesses/${businessId}/expenseCategories`, data);

    const newCat = { id: docId, ...data } as ExpenseCategory;
    set({ categories: [...categories, newCat] });
    return docId;
  }
}));
