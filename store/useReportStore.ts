import { create } from 'zustand';
import {
  addDoc, collection, deleteField, doc, getDocFromServer, getDocsFromServer,
  query, runTransaction, where,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import type { ReportSnapshot, ReportSnapshotViewData } from '@/types';
import { workspaceRevision } from '@/lib/workspace/revision';

interface ReportStore {
  snapshots: ReportSnapshot[];
  isLoading: boolean;
  loadError: boolean;
  businessId: string | null;
  setBusinessId: (id: string | null) => void;
  fetchSnapshots: () => Promise<void>;
  saveSnapshot: (data: Omit<ReportSnapshot, 'id' | 'createdAt' | 'shareId'>) => Promise<void>;
  publishSnapshot: (id: string) => Promise<void>;
  revokeSnapshot: (id: string) => Promise<void>;
  deleteSnapshot: (id: string) => Promise<void>;
}

const snapshotsCollection = 'report_snapshots';
const linksCollection = 'report_share_links';

export async function readPrivateReport(id: string, businessId: string): Promise<ReportSnapshotViewData | null> {
  const snapshot = await getDocFromServer(doc(db, snapshotsCollection, id));
  const data = snapshot.data() as ReportSnapshot | undefined;
  return data?.businessId === businessId ? data : null;
}

export async function readSharedReport(id: string): Promise<ReportSnapshotViewData | null> {
  const link = await getDocFromServer(doc(db, linksCollection, id));
  return link.exists() ? link.data().report as ReportSnapshotViewData : null;
}

export const useReportStore = create<ReportStore>((set, get) => {
  let fetchVersion = 0;

  return {
    snapshots: [],
    isLoading: false,
    loadError: false,
    businessId: null,

    setBusinessId: (businessId) => {
      if (get().businessId === businessId) return;
      fetchVersion++;
      set({ businessId, snapshots: [], isLoading: Boolean(businessId), loadError: false });
    },

    fetchSnapshots: async () => {
      const { businessId } = get();
      if (!businessId) return;

      const version = ++fetchVersion;
      set({ isLoading: true, loadError: false });
      try {
        const result = await getDocsFromServer(query(
          collection(db, snapshotsCollection), where('businessId', '==', businessId),
        ));
        const snapshots = result.docs
          .map((document) => ({ ...document.data(), id: document.id }) as ReportSnapshot)
          .sort((first, second) => second.createdAt.localeCompare(first.createdAt));
        if (version === fetchVersion) set({ snapshots, isLoading: false });
      } catch (error) {
        if (version !== fetchVersion) return;
        if (process.env.NODE_ENV !== 'production') console.error('Failed to fetch report snapshots', error);
        set({ snapshots: [], isLoading: false, loadError: true });
      }
    },

    saveSnapshot: async (data) => {
      await addDoc(collection(db, snapshotsCollection), { ...data, createdAt: new Date().toISOString() });
    },

    publishSnapshot: async (id) => {
      const isCurrent = workspaceRevision.capture();
      const source = doc(db, snapshotsCollection, id);
      const link = doc(collection(db, linksCollection));

      await runTransaction(db, async (transaction) => {
        const result = await transaction.get(source);
        const snapshot = result.data() as ReportSnapshot | undefined;
        if (!snapshot) throw new Error('Report snapshot is unavailable.');
        if (snapshot.shareId) return;

        const { name, type, createdAt, dateRange, filters, data } = snapshot;
        const report: ReportSnapshotViewData = {
          name, type, createdAt, dateRange, data,
          filters: {
            partyId: (filters?.partyId ?? 'all') === 'all' ? 'all' : 'filtered',
            itemId: (filters?.itemId ?? 'all') === 'all' ? 'all' : 'filtered',
          },
        };
        transaction.set(link, { snapshotId: id, report });
        transaction.update(source, { shareId: link.id });
      });
      if (isCurrent()) await get().fetchSnapshots();
    },

    revokeSnapshot: async (id) => {
      const isCurrent = workspaceRevision.capture();
      const source = doc(db, snapshotsCollection, id);
      await runTransaction(db, async (transaction) => {
        const result = await transaction.get(source);
        const shareId = result.data()?.shareId as string | undefined;
        if (!shareId) return;
        transaction.delete(doc(db, linksCollection, shareId));
        transaction.update(source, { shareId: deleteField() });
      });
      if (isCurrent()) await get().fetchSnapshots();
    },

    deleteSnapshot: async (id) => {
      const isCurrent = workspaceRevision.capture();
      const source = doc(db, snapshotsCollection, id);
      await runTransaction(db, async (transaction) => {
        const result = await transaction.get(source);
        if (!result.exists()) return;
        const shareId = result.data().shareId as string | undefined;
        if (shareId) transaction.delete(doc(db, linksCollection, shareId));
        transaction.delete(source);
      });
      if (isCurrent()) await get().fetchSnapshots();
    },
  };
});
