'use client';

import { useEffect, useState } from 'react';
import { useReportStore } from '@/store/useReportStore';
import { useAuth } from '@/hooks/useAuth';
import { format } from 'date-fns';
import { ArrowLeft, FileText, Trash2, Calendar, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useNotificationStore } from '@/store/useNotificationStore';

export default function SavedReportsPage() {
  const { businessId, isOwner, user } = useAuth();
  const {
    snapshots, isLoading, loadError, businessId: loadedBusinessId,
    fetchSnapshots, publishSnapshot, revokeSnapshot, deleteSnapshot,
  } = useReportStore();
  const addNotification = useNotificationStore((state) => state.addNotification);
  const [pending, setPending] = useState(false);
  const userId = user?.uid;

  useEffect(() => {
    if (userId && businessId) void fetchSnapshots();
  }, [businessId, userId, fetchSnapshots]);

  const copyLink = async (shareId: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/share/report/${shareId}`);
      addNotification('Public link copied.', 'success');
    } catch {
      addNotification('Could not copy the link. Open it and copy the address from your browser.', 'error');
    }
  };

  const changeSharing = async (action: () => Promise<void>, confirmation: string, success: string) => {
    if (pending || !window.confirm(confirmation)) return;
    setPending(true);
    try {
      await action();
      addNotification(success, 'success');
    } catch (error) {
      if (process.env.NODE_ENV !== 'production') console.error('Failed to change saved report', error);
      addNotification('Could not complete the report action.', 'error');
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-24 pt-4">
      <div className="flex items-center gap-4">
        <Link
          href="/reports"
          className="p-2 text-slate-400 hover:text-white hover:bg-white/5 rounded-full transition"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-3">
            <span className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center">
              <FileText className="w-4 h-4 text-blue-500" />
            </span>
            Saved Reports
          </h1>
          <p className="text-sm font-medium text-zinc-400 mt-1">Snapshots are private until the owner enables a public link.</p>
        </div>
      </div>

      <div className="bg-[#111] rounded-2xl shadow-sm border border-white/10 overflow-hidden min-h-[400px]">
        {isLoading || !userId || loadedBusinessId !== businessId ? (
          <div className="flex flex-col items-center justify-center h-[400px] text-zinc-500">
            <Loader2 className="w-8 h-8 animate-spin mb-4 text-brand-primary" />
            <p>Loading your saved snapshots...</p>
          </div>
        ) : loadError ? (
          <div className="flex flex-col items-center justify-center h-[400px] gap-4 text-zinc-400">
            <p>Could not load saved reports.</p>
            <button className="font-semibold text-brand-primary" onClick={() => void fetchSnapshots()}>Retry</button>
          </div>
        ) : snapshots.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-[400px] text-zinc-500 p-8 text-center">
            <FileText className="w-12 h-12 mb-4 opacity-20" />
            <h3 className="text-lg font-bold text-white mb-2">No Saved Reports</h3>
            <p className="max-w-sm mb-6">You haven&apos;t saved any report snapshots yet. Go to the Reports center to generate and save one.</p>
            <Link href="/reports" className="bg-white/5 text-white px-6 py-2 rounded-xl font-semibold hover:bg-white/10 transition-colors">
              Go to Reports
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-white/5">
            {snapshots.map(snapshot => (
              <div key={snapshot.id} className="p-6 hover:bg-white/[0.02] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="font-bold text-white text-lg">{snapshot.name}</h3>
                  <div className="flex flex-wrap items-center gap-4 mt-2 text-xs font-semibold text-zinc-500 font-mono tracking-wider">
                    <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> {format(new Date(snapshot.createdAt), 'MMM dd, yyyy')}</span>
                    <span className="uppercase text-brand-primary bg-brand-primary/10 px-2 py-0.5 rounded border border-brand-primary/20">{snapshot.type.replace('_', ' ')}</span>
                    <span>{snapshot.shareId ? 'Public link enabled' : 'Private'}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link href={`/reports/saved/${snapshot.id}`} className="px-4 py-2 bg-white/5 hover:bg-white/10 text-white rounded-xl font-semibold text-sm transition-colors flex items-center gap-2">
                    Open
                  </Link>
                  {snapshot.shareId && (
                    <>
                      <Link href={`/share/report/${snapshot.shareId}`} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-blue-400">
                        Open public link
                      </Link>
                      <button onClick={() => copyLink(snapshot.shareId!)} className="text-sm font-semibold text-blue-400">
                        Copy link
                      </button>
                    </>
                  )}
                  {isOwner && (
                    <>
                      {snapshot.shareId ? (
                        <button disabled={pending} onClick={() => changeSharing(
                          () => revokeSnapshot(snapshot.id),
                          'Revoke public access to this report?',
                          'Public link revoked.',
                        )} className="text-sm font-semibold text-amber-400 disabled:opacity-50">
                          Revoke link
                        </button>
                      ) : (
                        <button disabled={pending} onClick={() => changeSharing(
                          () => publishSnapshot(snapshot.id),
                          'Anyone with the link will be able to read this financial snapshot. Enable the public link?',
                          'Public link enabled.',
                        )} className="text-sm font-semibold text-blue-400 disabled:opacity-50">
                          Enable public link
                        </button>
                      )}
                      <button
                        disabled={pending}
                        aria-label={`Delete ${snapshot.name}`}
                        onClick={() => changeSharing(
                          () => deleteSnapshot(snapshot.id),
                          'Delete this saved report and revoke any public link?',
                          'Saved report deleted.',
                        )}
                        className="p-2 text-slate-500 hover:bg-red-500/10 hover:text-red-500 rounded-xl transition-colors disabled:opacity-50"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
