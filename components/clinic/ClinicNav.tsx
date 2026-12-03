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
import { usePermission } from '@/hooks/useAuth';
import type { ClinicBill, ClinicRole } from '@/types/clinic';
import { CreateBillModal } from '@/components/clinic/CreateBillModal';
import { BillReceiptModal } from '@/components/clinic/BillReceiptModal';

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
  const canEdit = usePermission('clinic', 'edit');
  const pathname = usePathname();
  const { settings, setActiveRole } = useClinicStore();
  const [internalBillOpen, setInternalBillOpen] = useState(false);
  const [postedBill, setPostedBill] = useState<ClinicBill | null>(null);

  const handleOpenBill = () => {
    if (onOpenNewBill) {
      onOpenNewBill();
    } else {
      setInternalBillOpen(true);
    }
  };

  useEffect(() => {
    if (!canEdit) return;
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
  }, [canEdit, onOpenNewBill]);

  return (
    <div className="flex flex-col gap-3.5 mb-6">
      {/* Top Header Glass Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-[#111411]/90 backdrop-blur-xl border border-white/[0.08] p-4 sm:p-5 shadow-sm">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          {/* Clinic Brand & Info */}
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shadow-sm shrink-0">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-lg sm:text-xl font-heading font-bold text-white tracking-tight">
                  {settings.clinicName || 'Clinic Workspace'}
                </h1>
                <span className="inline-flex items-center gap-1 text-[10px] uppercase font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 font-bold tracking-wider">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  Healthcare Hub
                </span>
              </div>
              <p className="text-xs text-zinc-400 font-medium mt-0.5">
                {settings.tagline || 'Patient billing, pharmacy inventory & clinic finance management'}
              </p>
            </div>
          </div>

          {/* Role Switcher & New Bill Action */}
          {canEdit && <div className="flex items-center flex-wrap gap-3">
            {/* Role Simulation Pill */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08] hover:border-white/15 transition-colors text-xs">
              <ShieldCheck className="w-4 h-4 text-amber-400" />
              <span className="text-zinc-400 text-[11px] font-medium hidden sm:inline">Role:</span>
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

            {/* New Bill CTA */}
            <button
              type="button"
              onClick={handleOpenBill}
              title="Shortcut: Press F2 key"
              className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-heading font-bold text-xs px-4 py-2.5 rounded-xl transition-all duration-200 active:scale-[0.98] shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>New Bill</span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono font-bold bg-zinc-950/20 text-zinc-950 rounded border border-zinc-950/30">
                F2
              </kbd>
            </button>
          </div>}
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
                      ? 'bg-emerald-500/10 text-emerald-400 font-semibold border border-emerald-500/20 shadow-sm'
                      : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
                  )}
                >
                  <tab.icon className={cn('w-3.5 h-3.5', isActive ? 'text-emerald-400' : 'text-zinc-500')} />
                  <span>{tab.name}</span>
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* Internal Modal for pages that don't pass onOpenNewBill */}
      {canEdit && !onOpenNewBill && (
        <CreateBillModal
          isOpen={internalBillOpen}
          onClose={() => setInternalBillOpen(false)}
          onBillCreated={setPostedBill}
        />
      )}
      <BillReceiptModal bill={postedBill} isOpen={Boolean(postedBill)} onClose={() => setPostedBill(null)} />
    </div>
  );
}
