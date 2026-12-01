'use client';

import { useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useClinicStore } from '@/store/useClinicStore';
import { Stethoscope, ArrowRight } from 'lucide-react';
import Link from 'next/link';

export default function ClinicLayout({ children }: { children: React.ReactNode }) {
  const { isClinic, business, updateBusinessIndustry, loading } = useAuth();
  const fetchClinicData = useClinicStore((state) => state.fetchClinicData);

  useEffect(() => {
    if (isClinic) void fetchClinicData();
  }, [isClinic, fetchClinicData]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-[#54D68C]"></div>
      </div>
    );
  }

  // If user business is not a clinic/hospital, show prompt with quick enable
  if (!isClinic) {
    return (
      <div className="max-w-2xl mx-auto my-12 p-8 rounded-3xl bg-[#171916] border border-white/10 shadow-2xl text-center space-y-6">
        <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto shadow-sm">
          <Stethoscope className="w-8 h-8" />
        </div>

        <div>
          <h2 className="font-heading font-bold text-2xl text-white">Clinic & Healthcare Workspace</h2>
          <p className="text-sm text-zinc-400 mt-2 leading-relaxed">
            This module provides patient billing, doctor tariff management, pharmacy stock batching, and healthcare GST reports.
            Your current business industry is set to{' '}
            <strong className="text-white capitalize">{business?.industry || 'General Business'}</strong>.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-black/40 border border-white/5 text-xs text-zinc-400 text-left space-y-1.5">
          <div className="font-semibold text-white">Included in Clinic Workspace:</div>
          <div>• Reception-speed patient billing & thermal receipts</div>
          <div>• Doctor consultation fees & commission payouts</div>
          <div>• Pharmacy inventory with batch expiry tracking</div>
          <div>• Healthcare GST exemption and tax summaries</div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <button
            onClick={() => updateBusinessIndustry('clinic')}
            className="w-full sm:w-auto px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-heading font-bold text-xs shadow-sm transition-all flex items-center justify-center gap-2"
          >
            <span>Enable Clinic Mode for {business?.name || 'My Business'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <Link
            href="/dashboard"
            className="w-full sm:w-auto px-6 py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-white font-heading font-bold text-xs transition-colors"
          >
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
