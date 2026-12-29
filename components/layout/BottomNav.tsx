'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, BarChart2, ShoppingCart, Package, Menu, Wallet, Receipt, FileText, Stethoscope } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { ModulePermissions } from '@/types';

interface BottomNavProps {
  onMenuClick: () => void;
  menuOpen: boolean;
}

const allBottomNavItems: { name: string; href: string; icon: typeof Home; module: keyof ModulePermissions | null }[] = [
  { name: 'Today', href: '/dashboard', icon: Home, module: null },
  { name: 'Clinic', href: '/clinic', icon: Stethoscope, module: 'clinic' },
  { name: 'Sales', href: '/sales', icon: BarChart2, module: 'sales' },
  { name: 'Purchases', href: '/purchases', icon: ShoppingCart, module: 'purchases' },
  { name: 'Items', href: '/inventory', icon: Package, module: 'inventory' },
  { name: 'Expenses', href: '/expenses', icon: Receipt, module: 'expenses' },
  { name: 'Banking', href: '/banking', icon: Wallet, module: 'banking' },
  { name: 'Reports', href: '/reports', icon: FileText, module: 'reports' },
];

export function BottomNav({ onMenuClick, menuOpen }: BottomNavProps) {
  const pathname = usePathname();
  const { checkPermission, isClinic } = useAuth();

  const bottomNavItems = allBottomNavItems.filter((item) => {
    if (item.module === 'clinic' && !isClinic) return false;
    if (!item.module) return true;
    return checkPermission(item.module, 'view');
  }).slice(0, 4);

  // Hide bottom tab bar on dedicated creation/editing form routes that dock their own bottom action bars
  const isFormActionPage = 
    pathname.includes('/new') ||
    pathname.includes('/import') ||
    Boolean(pathname.match(/\/(parties|inventory|banking)\/[^/]+$/));

  if (isFormActionPage) {
    return null;
  }

  const current = bottomNavItems.find(item => pathname === item.href || pathname.startsWith(item.href + '/'));
  const tab = 'flex min-h-14 flex-1 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium focus-visible:outline-offset-[-3px]';
  const active = 'bg-emerald-400/15 text-emerald-200';
  return (
    <nav aria-label="Mobile workspace navigation"
      className="fixed inset-x-1 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md rounded-2xl border border-white/15 bg-zinc-950 p-1 text-zinc-300 shadow-xl lg:hidden">
      {bottomNavItems.map(({ name, href, icon: Icon }) => (
        <Link key={href} href={href} aria-current={current?.href === href ? 'page' : undefined}
          className={cn(tab, current?.href === href && active)}>
          <Icon size={20} aria-hidden />{name}
        </Link>
      ))}
      <button type="button" onClick={onMenuClick} aria-expanded={menuOpen} aria-controls="workspace-drawer"
        className={cn(tab, (!current || menuOpen) && active)}>
        <Menu size={20} aria-hidden />More
      </button>
    </nav>
  );
}
