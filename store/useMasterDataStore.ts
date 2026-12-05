import { create } from 'zustand';
import { Party, Item, Godown, StockTransfer } from '@/types';
import { getCollection, addDocument, updateDocument, deleteDocument } from '@/lib/firebase/firestore';
import { sendSystemNotification } from '@/hooks/useSystemNotifications';
import { workspaceRevision } from '@/lib/workspace/revision';
import { db } from '@/lib/firebase/config';
import { commitStock } from '@/lib/inventory/commitStock';
import type { InventoryOperation } from '@/lib/inventory/stock';
import { commitImportRow } from '@/lib/import/commitRow';
import { doc, collection, runTransaction } from 'firebase/firestore';
import { itemCatalogFields } from '@/lib/inventory/catalog';
import { updateBarcodeClaim } from '@/lib/inventory/barcodes';

interface MasterDataState {
  parties: Party[];
  items: Item[];
  godowns: Godown[];
  stockTransfers: StockTransfer[];
  isLoading: boolean;
  dataReady: boolean;
  businessId: string | null;
  canViewParties: boolean;
  canViewInventory: boolean;

  // Actions
  setBusinessId: (id: string | null, canViewParties?: boolean, canViewInventory?: boolean) => void;
  fetchData: () => Promise<void>;

  addParty: (party: Omit<Party, 'id' | 'currentBalance'>) => Promise<string>;
  importParty: (party: Omit<Party, 'id' | 'currentBalance'>, token: string) => ReturnType<typeof commitImportRow>;
  updateParty: (id: string, updates: Partial<Party>) => Promise<void>;
  deleteParty: (id: string) => Promise<void>;

  addItem: (item: Omit<Item, 'id' | 'currentStock'>) => Promise<string>;
  importItem: (item: Omit<Item, 'id' | 'currentStock'>, token: string) => ReturnType<typeof commitImportRow>;
  updateItem: (id: string, updates: Partial<Item>) => Promise<void>;
  deleteItem: (id: string) => Promise<void>;

  adjustStock: (itemId: string, type: 'add' | 'reduce', quantity: number, reason: string, notes?: string, godownId?: string) => Promise<void>;

  addGodown: (godown: Omit<Godown, 'id'>) => Promise<string>;
  updateGodown: (id: string, updates: Partial<Godown>) => Promise<void>;
  deleteGodown: (id: string) => Promise<void>;

  saveStock: (operation: InventoryOperation, operationId: string) => Promise<void>;
}

export const useMasterDataStore = create<MasterDataState>((set, get) => ({
  parties: [],
  items: [],
  godowns: [],
  stockTransfers: [],
  isLoading: false,
  dataReady: false,
  businessId: null,
  canViewParties: false,
  canViewInventory: false,

  setBusinessId: (id, canViewParties = false, canViewInventory = false) => {
    set({
      businessId: id, canViewParties, canViewInventory, isLoading: Boolean(id), dataReady: false,
      parties: [], items: [], godowns: [], stockTransfers: [],
    });
    if (id) void get().fetchData();
  },

  fetchData: async () => {
    const isCurrent = workspaceRevision.capture();
    const { businessId, canViewParties, canViewInventory } = get();
    if (!businessId) return;

    set({ isLoading: true });
    try {
      const [partiesData, itemsData, godownsData, transfersData] = await Promise.all([
        canViewParties ? getCollection<Party>(`businesses/${businessId}/parties`) : [],
        canViewInventory ? getCollection<Item>(`businesses/${businessId}/items`) : [],
        canViewInventory ? getCollection<Godown>(`businesses/${businessId}/godowns`) : [],
        canViewInventory ? getCollection<StockTransfer>(`businesses/${businessId}/stock_transfers`) : [],
      ]);
      if (!isCurrent()) return;
      set((state) => {
        const currentItems = new Map(state.items.map((item) => [item.id, item]));
        return {
          parties: partiesData,
          items: itemsData.map((item) => {
            const local = currentItems.get(item.id);
            return local && (local.stockRevision ?? 0) > (item.stockRevision ?? 0) ? local : item;
          }),
          godowns: godownsData,
          stockTransfers: [...new Map([...state.stockTransfers, ...transfersData].map((transfer) => [transfer.id, transfer])).values()],
          isLoading: false,
          dataReady: true,
        };
      });
    } catch (error) {
      if (!isCurrent()) return;
      console.error("Error fetching master data:", error);
      set({ isLoading: false, dataReady: false });
    }
  },

  addParty: async (partyData) => {
    const isCurrent = workspaceRevision.capture();
    const { businessId, parties } = get();
    if (!businessId) throw new Error("No business selected");

    // Add computed balance same as opening for new party
    const newPartyData = { ...partyData, currentBalance: partyData.openingBalance };
    const docId = await addDocument(`businesses/${businessId}/parties`, newPartyData);

    const newParty = { id: docId, ...newPartyData } as Party;
    if (isCurrent()) set({ parties: [...parties, newParty] });
    return docId;
  },

  importParty: (party, token) => {
    const { businessId, parties } = get();
    if (!businessId) throw new Error('Open a workspace first.');
    return commitImportRow(db, businessId, token, { kind: 'parties', row: { ...party, currentBalance: party.openingBalance } },
      parties, workspaceRevision.capture());
  },

  updateParty: async (id, updates) => {
    const isCurrent = workspaceRevision.capture();
    const { businessId, parties } = get();
    if (!businessId) throw new Error("No business selected");

    await updateDocument(`businesses/${businessId}/parties`, id, updates);

    if (isCurrent()) set({
      parties: parties.map(p => p.id === id ? { ...p, ...updates } : p)
    });
  },

  deleteParty: async (id) => {
    const isCurrent = workspaceRevision.capture();
    const { businessId, parties } = get();
    if (!businessId) throw new Error("No business selected");

    await deleteDocument(`businesses/${businessId}/parties`, id);

    if (isCurrent()) set({
      parties: parties.filter(p => p.id !== id)
    });
  },

  addItem: async (itemData) => {
    const isCurrent = workspaceRevision.capture();
    const { businessId, items } = get();
    if (!businessId) throw new Error("No business selected");

    // Initial stock
    const newItemData = { ...itemData, ...itemCatalogFields(itemData), currentStock: itemData.openingStock };
    const business = doc(db, 'businesses', businessId);
    const itemRef = doc(collection(business, 'items'));
    await runTransaction(db, async tx => {
      if (!await updateBarcodeClaim(tx, business, itemRef.id, '', newItemData.barcode)) {
        throw new Error('This barcode already belongs to another item.');
      }
      tx.set(itemRef, newItemData);
    });
    const docId = itemRef.id;

    const newItem = { id: docId, ...newItemData } as Item;
    if (isCurrent()) set({ items: [...items, newItem] });
    return docId;
  },

  importItem: (item, token) => {
    const { businessId, items } = get();
    if (!businessId) throw new Error('Open a workspace first.');
    return commitImportRow(db, businessId, token, { kind: 'items', row: { ...item, ...itemCatalogFields(item), currentStock: item.openingStock } },
      items, workspaceRevision.capture());
  },

  updateItem: async (id, updates) => {
    const isCurrent = workspaceRevision.capture();
    const { businessId, items } = get();
    if (!businessId) throw new Error("No business selected");

    await updateDocument(`businesses/${businessId}/items`, id, updates);

    if (isCurrent()) set({
      items: items.map(i => i.id === id ? { ...i, ...updates } : i)
    });
  },

  deleteItem: async (id) => {
    const isCurrent = workspaceRevision.capture();
    const { businessId, items } = get();
    if (!businessId) throw new Error("No business selected");

    const business = doc(db, 'businesses', businessId);
    const itemRef = doc(business, 'items', id);
    await runTransaction(db, async tx => {
      const saved = await tx.get(itemRef);
      if (!saved.exists()) return;
      await updateBarcodeClaim(tx, business, id, saved.get('barcode') ?? '', '');
      tx.delete(itemRef);
    });

    if (isCurrent()) set({
      items: items.filter(i => i.id !== id)
    });
  },

  adjustStock: (itemId, type, quantity, reason, notes, godownId) => get().saveStock({
    kind: 'adjust', itemId, reason, notes,
    change: { type, quantity, godownId: godownId || '' },
  }, crypto.randomUUID()),

  addGodown: async (godownData) => {
    const isCurrent = workspaceRevision.capture();
    const { businessId, godowns } = get();
    if (!businessId) throw new Error("No business selected");

    // If it's the first godown, or marked as default, make sure we only have one default
    const isDefault = godownData.isDefault || godowns.length === 0;

    if (isDefault && godowns.length > 0) {
      // Find current default and unset it (requires iterating, simplest approach for MVP is just UI enforcement, but we can do a quick map)
      const currentDefault = godowns.find(g => g.isDefault);
      if (currentDefault) {
        await updateDocument(`businesses/${businessId}/godowns`, currentDefault.id, { isDefault: false });
      }
    }

    const docId = await addDocument(`businesses/${businessId}/godowns`, { ...godownData, isDefault });
    const newGodown = { id: docId, ...godownData, isDefault } as Godown;

    if (!isCurrent()) return docId;
    // Refresh to get clean state if requested default changed things
    if (isDefault && godowns.length > 0) {
      get().fetchData();
    } else {
      set({ godowns: [...godowns, newGodown] });
    }

    return docId;
  },

  updateGodown: async (id, updates) => {
    const isCurrent = workspaceRevision.capture();
    const { businessId, godowns } = get();
    if (!businessId) throw new Error("No business selected");

    if (updates.isDefault) {
      const currentDefault = godowns.find(g => g.isDefault && g.id !== id);
      if (currentDefault) {
        await updateDocument(`businesses/${businessId}/godowns`, currentDefault.id, { isDefault: false });
      }
    }

    await updateDocument(`businesses/${businessId}/godowns`, id, updates);
    if (isCurrent()) void get().fetchData(); // Simplest to refetch to ensure default states sync
  },

  deleteGodown: async (id) => {
    const isCurrent = workspaceRevision.capture();
    const { businessId, godowns } = get();
    if (!businessId) throw new Error("No business selected");

    await deleteDocument(`businesses/${businessId}/godowns`, id);
    if (isCurrent()) set({ godowns: godowns.filter(g => g.id !== id) });
  },

  saveStock: async (operation, operationId) => {
    const isCurrent = workspaceRevision.capture();
    const { businessId } = get();
    if (!businessId) throw new Error('No business selected.');

    const { item, previousStock, applied, transfer } = await commitStock(db, businessId, operationId, operation);
    if (!isCurrent() || get().businessId !== businessId) return;
    set((state) => ({
      items: state.items.map((current) => current.id === item.id && (current.stockRevision ?? 0) <= (item.stockRevision ?? 0)
        ? item : current),
      stockTransfers: transfer && !state.stockTransfers.some(({ id }) => id === transfer.id)
        ? [transfer, ...state.stockTransfers] : state.stockTransfers,
    }));

    if (applied && previousStock > item.lowStockAlertLimit && item.currentStock <= item.lowStockAlertLimit) {
      sendSystemNotification(
        'Low Stock Alert! ⚠️',
        `${item.name} has fallen below its low stock alert limit. Only ${item.currentStock} ${item.unit} remaining.`,
      );
    }
  },
}));
