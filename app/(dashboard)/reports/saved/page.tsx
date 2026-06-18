'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useReportStore } from '@/store/useReportStore';
import { useAuth } from '@/hooks/useAuth';
import { format } from 'date-fns';
import { ArrowLeft, FileText, Share2, Trash2, Calendar, Link as LinkIcon, Loader2 } from 'lucide-react';
import Link from 'next/link';

export default function SavedReportsPage() {
  const router = useRouter();
  const { profile } = useAuth();
  const { snapshots, isLoading, setBusinessId, deleteSnapshot } = useReportStore();
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.currentBusinessId) {
      setBusinessId(profile.currentBusinessId);
    }
  }, [profile, setBusinessId]);

  const handleShare = async (id: string, name: string) => {
    const url = `${window.location.origin}/share/report/${id}`;
    
    if (navigator.share) {
      try {
        await navigator.share({
          title: name,
          text: `Check out this financial report: ${name}`,
          url: url,
        });
        return;
      } catch (err) {
        console.error("Share failed", err);
      }
    }
    
    // Fallback to clipboard
    navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleDelete = async (id: string) => {
    if (confirm("Are you sure you want to delete this saved report snapshot?")) {
      await deleteSnapshot(id);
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
          <p className="text-sm font-medium text-zinc-400 mt-1">Access your historical report snapshots and share them.</p>
        </div>
      </div>

      <div className="bg-[#111] rounded-2xl shadow-sm border border-white/10 overflow-hidden min-h-[400px]">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center h-[400px] text-zinc-500">
            <Loader2 className="w-8 h-8 animate-spin mb-4 text-brand-primary" />
            <p>Loading your saved snapshots...</p>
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
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <Link href={`/share/report/${snapshot.id}`} target="_blank" className="px-4 py-2 bg-white/5 hover:bg-white/10 text-white rounded-xl font-semibold text-sm transition-colors flex items-center gap-2">
                    Open
                  </Link>
                  <button 
                    onClick={() => handleShare(snapshot.id, snapshot.name)}
                    className="px-4 py-2 bg-blue-500/10 hover:bg-blue-500/20 text-blue-500 border border-blue-500/20 rounded-xl font-semibold text-sm transition-colors flex items-center gap-2"
                  >
                    {copiedId === snapshot.id ? <LinkIcon className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
                    {copiedId === snapshot.id ? 'Copied!' : 'Share'}
                  </button>
                  <button 
                    onClick={() => handleDelete(snapshot.id)}
                    className="p-2 text-slate-500 hover:bg-red-500/10 hover:text-red-500 rounded-xl transition-colors"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
