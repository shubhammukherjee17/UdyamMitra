'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Receipt,
  ClockAlert,
  Users,
  UserCheck,
  Package,
  Truck,
  IndianRupee,
  FileSpreadsheet,
  TrendingUp,
  FileText,
  History,
  Settings,
  ShieldCheck,
  Plus,
  Stethoscope
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useClinicStore } from '@/store/useClinicStore';
import { ClinicRole } from '@/types/clinic';
import { CreateBillModal } from '@/components/clinic/CreateBillModal';

interface ClinicNavProps {
  onOpenNewBill?: () => void;
}

const navTabs = [
  { name: 'Dashboard', href: '/clinic', icon: LayoutDashboard },
  { name: 'Billing', href: '/clinic/billing', icon: Receipt },
  { name: 'Outstanding AR', href: '/clinic/billing/outstanding', icon: ClockAlert },
  { name: 'Patients', href: '/clinic/patients', icon: Users },
  { name: 'Doctors & Tariffs', href: '/clinic/doctors', icon: UserCheck },
  { name: 'Pharmacy Stock', href: '/clinic/inventory', icon: Package },
  { name: 'Suppliers', href: '/clinic/vendors', icon: Truck },
  { name: 'Expenses', href: '/clinic/expenses', icon: IndianRupee },
  { name: 'GST & Taxes', href: '/clinic/gst', icon: FileSpreadsheet },
  { name: 'Cash Flow', href: '/clinic/cashflow', icon: TrendingUp },
  { name: 'Reports', href: '/clinic/reports', icon: FileText },
  { name: 'Audit Trail', href: '/clinic/audit', icon: History },
  { name: 'Settings', href: '/clinic/settings', icon: Settings }
];

const availableRoles: ClinicRole[] = [
  'Owner/Admin',
  'Receptionist',
  'Doctor',
  'Accountant',
  'Inventory Manager'
];

export function ClinicNav({ onOpenNewBill }: ClinicNavProps) {
  const pathname = usePathname();
  const { settings, setActiveRole } = useClinicStore();
  const [internalBillOpen, setInternalBillOpen] = useState(false);

  const handleOpenBill = () => {
    if (onOpenNewBill) {
      onOpenNewBill();
    } else {
      setInternalBillOpen(true);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Check for F2 key
      if (e.key === 'F2') {
        e.preventDefault();
        e.stopPropagation();
        handleOpenBill();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onOpenNewBill]);

  return (
    <div className="flex flex-col gap-3.5 mb-6">
      {/* Top Header Glass Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-[#111411]/90 backdrop-blur-xl border border-white/[0.08] p-4 sm:p-5 shadow-[0_8px_30px_rgba(0,0,0,0.4)]">
        {/* Soft Background Gradient Glow */}
        <div className="absolute -top-16 -left-16 w-56 h-56 bg-[#54D68C]/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-16 right-0 w-56 h-56 bg-[#FFB871]/5 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          {/* Clinic Brand & Info */}
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#54D68C]/20 to-[#54D68C]/5 border border-[#54D68C]/30 flex items-center justify-center text-[#54D68C] shadow-[0_0_20px_rgba(84,214,140,0.15)] shrink-0">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-lg sm:text-xl font-heading font-bold text-white tracking-tight">
                  {settings.clinicName || 'Clinic Workspace'}
                </h1>
                <span className="inline-flex items-center gap-1 text-[10px] uppercase font-mono px-2.5 py-0.5 rounded-full bg-[#54D68C]/10 text-[#54D68C] border border-[#54D68C]/25 font-bold tracking-wider">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#54D68C] animate-pulse" />
                  Healthcare Hub
                </span>
              </div>
              <p className="text-xs text-[#9A9C97] font-medium mt-0.5">
                {settings.tagline || 'Patient billing, pharmacy inventory & clinic finance management'}
              </p>
            </div>
          </div>

          {/* Role Switcher & New Bill Action */}
          <div className="flex items-center flex-wrap gap-3">
            {/* Role Simulation Pill */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08] hover:border-white/15 transition-colors text-xs">
              <ShieldCheck className="w-4 h-4 text-[#FFB871]" />
              <span className="text-[#9A9C97] text-[11px] font-medium hidden sm:inline">Role:</span>
              <select
                value={settings.activeRole}
                onChange={(e) => setActiveRole(e.target.value as ClinicRole)}
                className="bg-transparent text-white font-medium focus:outline-none cursor-pointer text-xs pr-1"
              >
                {availableRoles.map((role) => (
                  <option key={role} value={role} className="bg-[#171916] text-white">
                    {role}
                  </option>
                ))}
              </select>
            </div>

            {/* Glowing New Bill CTA */}
            <button
              type="button"
              onClick={handleOpenBill}
              title="Shortcut: Press F2 key"
              className="flex items-center gap-2 bg-[#54D68C] hover:bg-[#45c77e] text-[#062E1B] font-heading font-bold text-xs px-4 py-2.5 rounded-xl transition-all duration-200 active:scale-[0.98] shadow-[0_0_20px_rgba(84,214,140,0.3)] hover:shadow-[0_0_25px_rgba(84,214,140,0.45)] cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>New Bill</span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono font-bold bg-[#062E1B]/20 text-[#062E1B] rounded border border-[#062E1B]/30">
                F2
              </kbd>
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal Nav Bar with Smooth Pill Tabs */}
      <div className="relative">
        <div className="overflow-x-auto pb-1 scrollbar-none">
          <div className="flex items-center gap-1.5 min-w-max p-1.5 bg-[#111411]/80 backdrop-blur-md rounded-2xl border border-white/[0.06] shadow-sm">
            {navTabs.map((tab) => {
              const isActive =
                tab.href === '/clinic'
                  ? pathname === '/clinic'
                  : tab.href === '/clinic/billing'
                  ? pathname === '/clinic/billing'
                  : pathname === tab.href || pathname.startsWith(tab.href + '/');

              return (
                <Link
                  key={tab.name}
                  href={tab.href}
                  className={cn(
                    'flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium transition-all duration-200',
                    isActive
                      ? 'bg-[#54D68C]/15 text-[#54D68C] font-semibold border border-[#54D68C]/30 shadow-[0_2px_10px_rgba(84,214,140,0.15)]'
                      : 'text-[#9A9C97] hover:text-white hover:bg-white/[0.04]'
                  )}
                >
                  <tab.icon className={cn('w-3.5 h-3.5', isActive ? 'text-[#54D68C]' : 'text-[#7D807B]')} />
                  <span>{tab.name}</span>
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* Internal Modal for pages that don't pass onOpenNewBill */}
      {!onOpenNewBill && (
        <CreateBillModal
          isOpen={internalBillOpen}
          onClose={() => setInternalBillOpen(false)}
        />
      )}
    </div>
  );
}
