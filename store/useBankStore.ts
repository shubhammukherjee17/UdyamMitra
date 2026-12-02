import { create } from 'zustand';
import { collection, deleteDoc, doc, getDocsFromServer, runTransaction } from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import { AccountChangeError, mergeAccountEdit, readAccount, validateAccount, type AccountFields, type BankAccount } from '@/lib/banking/accounts';
import { workspaceRevision } from '@/lib/workspace/revision';

interface BankState {
  accounts: BankAccount[];
  isLoading: boolean;
  accountsReady: boolean;
  businessId: string | null;
  setBusinessId: (id: string | null) => void;
  fetchAccounts: () => Promise<void>;
  addAccount: (id: string, account: AccountFields) => Promise<void>;
  updateAccount: (original: BankAccount, account: AccountFields) => Promise<void>;
  deleteAccount: (id: string) => Promise<void>;
}

function bankAccounts(businessId: string) {
  return collection(db, 'businesses', businessId, 'bank_accounts');
}

export const useBankStore = create<BankState>((set, get) => {
  let fetchVersion = 0;

  function activeWorkspace() {
    const businessId = get().businessId;
    if (!businessId) throw new Error('Open a workspace to manage accounts.');
    const current = workspaceRevision.capture();
    return { businessId, isCurrent: () => current() && get().businessId === businessId };
  }

  return {
    accounts: [], isLoading: false, accountsReady: false, businessId: null,
    setBusinessId: (businessId) => {
      fetchVersion++;
      set({ businessId, accounts: [], isLoading: Boolean(businessId), accountsReady: false });
      if (businessId) void get().fetchAccounts();
    },
    fetchAccounts: async () => {
      if (!get().businessId) return;
      const { businessId, isCurrent } = activeWorkspace();
      const version = ++fetchVersion;
      set({ isLoading: true });
      try {
        const result = await getDocsFromServer(bankAccounts(businessId));
        const accounts = result.docs.map(entry => readAccount(entry.id, entry.data()));
        if (isCurrent() && version === fetchVersion) set({ accounts, isLoading: false, accountsReady: true });
      } catch {
        if (isCurrent() && version === fetchVersion) set({ accounts: [], isLoading: false, accountsReady: false });
      }
    },
    addAccount: async (id, input) => {
      const account = validateAccount({ ...input, currentBalance: input.openingBalance });
      const { businessId, isCurrent } = activeWorkspace();
      const reference = doc(bankAccounts(businessId), id);
      await runTransaction(db, async transaction => {
        const existing = await transaction.get(reference);
        if (!existing.exists()) transaction.set(reference, account);
        else if ((Object.entries(account) as [keyof AccountFields, unknown][]).some(([field, value]) => existing.get(field) !== value)) {
          throw new AccountChangeError('The saved account has changed. Return to Banking to review it.');
        }
      });
      if (isCurrent()) await get().fetchAccounts();
    },
    updateAccount: async (original, input) => {
      const { businessId, isCurrent } = activeWorkspace();
      const reference = doc(bankAccounts(businessId), original.id);
      await runTransaction(db, async transaction => {
        const existing = await transaction.get(reference);
        if (!existing.exists()) throw new AccountChangeError('This account has been deleted.');
        transaction.update(reference, mergeAccountEdit(original, readAccount(reference.id, existing.data()), input));
      });
      if (isCurrent()) await get().fetchAccounts();
    },
    deleteAccount: async (id) => {
      const { businessId, isCurrent } = activeWorkspace();
      await deleteDoc(doc(bankAccounts(businessId), id));
      if (isCurrent()) await get().fetchAccounts();
    },
  };
});
