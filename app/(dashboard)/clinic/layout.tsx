'use client';

import { useAuth } from '@/hooks/useAuth';
import { Stethoscope, ShieldAlert, ArrowRight, Settings } from 'lucide-react';
import Link from 'next/link';

export default function ClinicLayout({ children }: { children: React.ReactNode }) {
  const { isClinic, business, updateBusinessIndustry, loading } = useAuth();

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
        <div className="w-16 h-16 rounded-2xl bg-[#54D68C]/15 border border-[#54D68C]/30 text-[#54D68C] flex items-center justify-center mx-auto shadow-[0_0_25px_rgba(84,214,140,0.2)]">
          <Stethoscope className="w-8 h-8" />
        </div>

        <div>
          <h2 className="font-heading font-bold text-2xl text-white">Clinic & Healthcare Workspace</h2>
          <p className="text-sm text-[#9A9C97] mt-2 leading-relaxed">
            This module provides patient billing, doctor tariff management, pharmacy stock batching, and healthcare GST reports.
            Your current business industry is set to{' '}
            <strong className="text-white capitalize">{business?.industry || 'General Business'}</strong>.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-black/40 border border-white/5 text-xs text-[#9A9C97] text-left space-y-1.5">
          <div className="font-semibold text-white">Included in Clinic Workspace:</div>
          <div>• Reception-speed patient billing & thermal receipts</div>
          <div>• Doctor consultation fees & commission payouts</div>
          <div>• Pharmacy inventory with batch expiry tracking</div>
          <div>• Healthcare GST exemption and tax summaries</div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <button
            onClick={() => updateBusinessIndustry('clinic')}
            className="w-full sm:w-auto px-6 py-3 rounded-full bg-[#54D68C] hover:bg-[#43c47a] text-[#062E1B] font-heading font-bold text-xs shadow-lg shadow-[#54D68C]/20 transition-all flex items-center justify-center gap-2"
          >
            <span>Enable Clinic Mode for {business?.name || 'My Business'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <Link
            href="/dashboard"
            className="w-full sm:w-auto px-6 py-3 rounded-full bg-white/5 hover:bg-white/10 text-white font-heading font-bold text-xs transition-colors"
          >
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
