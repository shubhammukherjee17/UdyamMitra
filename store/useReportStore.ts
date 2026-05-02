import { create } from 'zustand';
import { collection, addDoc, getDocs, doc, getDoc, query, where, orderBy, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import { ReportSnapshot } from '@/types';

interface ReportStore {
  snapshots: ReportSnapshot[];
  isLoading: boolean;
  businessId: string | null;
  setBusinessId: (id: string | null) => void;
  fetchSnapshots: () => Promise<void>;
  getSnapshot: (id: string) => Promise<ReportSnapshot | null>;
  saveSnapshot: (snapshotData: Omit<ReportSnapshot, 'id' | 'createdAt'>) => Promise<string>;
  deleteSnapshot: (id: string) => Promise<void>;
}

export const useReportStore = create<ReportStore>((set, get) => ({
  snapshots: [],
  isLoading: false,
  businessId: null,

  setBusinessId: (id) => {
    set({ businessId: id });
    if (id) {
      get().fetchSnapshots();
    } else {
      set({ snapshots: [] });
    }
  },

  fetchSnapshots: async () => {
    const { businessId } = get();
    if (!businessId) return;

    set({ isLoading: true });
    try {
      const q = query(
        collection(db, 'report_snapshots'),
        where('businessId', '==', businessId),
        orderBy('createdAt', 'desc')
      );
      const snapshot = await getDocs(q);
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ReportSnapshot));
      set({ snapshots: data });
    } catch (error) {
      console.error("Failed to fetch report snapshots:", error);
    } finally {
      set({ isLoading: false });
    }
  },

  getSnapshot: async (id: string) => {
    try {
      const docRef = doc(db, 'report_snapshots', id);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        return { id: docSnap.id, ...docSnap.data() } as ReportSnapshot;
      }
      return null;
    } catch (error) {
      console.error("Failed to fetch snapshot details:", error);
      return null;
    }
  },

  saveSnapshot: async (snapshotData) => {
    try {
      set({ isLoading: true });
      const docRef = await addDoc(collection(db, 'report_snapshots'), {
        ...snapshotData,
        createdAt: new Date().toISOString()
      });
      await get().fetchSnapshots();
      return docRef.id;
    } catch (error) {
      console.error("Failed to save report snapshot:", error);
      throw error;
    } finally {
      set({ isLoading: false });
    }
  },

  deleteSnapshot: async (id: string) => {
    try {
      set({ isLoading: true });
      await deleteDoc(doc(db, 'report_snapshots', id));
      await get().fetchSnapshots();
    } catch (error) {
      console.error("Failed to delete snapshot:", error);
      throw error;
    } finally {
      set({ isLoading: false });
    }
  }
}));
