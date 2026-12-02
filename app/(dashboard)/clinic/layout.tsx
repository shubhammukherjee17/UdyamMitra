'use client';

import { useEffect } from 'react';
import { useClinicStore } from '@/store/useClinicStore';

export default function ClinicLayout({ children }: { children: React.ReactNode }) {
  const fetchClinicData = useClinicStore(state => state.fetchClinicData);
  const isLoading = useClinicStore(state => state.isLoading);
  const loadError = useClinicStore(state => state.loadError);

  useEffect(() => {
    void fetchClinicData();
  }, [fetchClinicData]);

  if (isLoading) return <p role="status" className="p-6 text-zinc-300">Loading clinic workspace…</p>;
  if (loadError) return (
    <div className="space-y-3 p-6">
      <p role="alert" className="text-red-300">{loadError}</p>
      <button type="button" onClick={() => void fetchClinicData()} className="rounded-lg bg-emerald-500 px-4 py-2 text-black">
        Retry
      </button>
    </div>
  );

  return children;
}
