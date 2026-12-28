import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  BarChart2,
  ShoppingCart,
  ClipboardList,
  Users,
  Package,
  FileText,
  Sparkles,
  Calculator,
  Landmark,
  Wallet,
  Settings,
  HelpCircle,
  ShieldCheck,
  Plus,
  LogOut,
  IndianRupee,
  Stethoscope,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { useMemo } from 'react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { workspaceCreateAction } from '@/lib/workspace/navigation';

interface SidebarProps {
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
}

export function Sidebar({ isOpen, setIsOpen }: SidebarProps) {
  const pathname = usePathname();
  const { logout, profile, isClinic, checkPermission, canManageTeam } = useAuth();
  const action = workspaceCreateAction(checkPermission);
  const closeButton = useRef<HTMLButtonElement>(null);

  const navItems = useMemo(() => {
    const rawItems: { name: string; href: string; icon: typeof Home; module: keyof import('@/types').ModulePermissions | null }[] = [
      { name: 'Home', href: '/dashboard', icon: Home, module: null },
      ...(isClinic ? [{ name: 'Clinic Workspace', href: '/clinic', icon: Stethoscope, module: 'clinic' as const }] : []),
      { name: 'Sales', href: '/sales', icon: BarChart2, module: 'sales' },
      { name: 'Purchases', href: '/purchases', icon: ShoppingCart, module: 'purchases' },
      { name: 'Orders', href: '/purchases/orders', icon: ClipboardList, module: 'purchases' },
      { name: 'Expenses', href: '/expenses', icon: IndianRupee, module: 'expenses' },
      { name: 'Parties', href: '/parties', icon: Users, module: 'parties' },
      { name: 'Items', href: '/inventory', icon: Package, module: 'inventory' },
      { name: 'Banking', href: '/banking', icon: Wallet, module: 'banking' },
      { name: 'Reports', href: '/reports', icon: FileText, module: 'reports' },
      { name: 'AI Insights', href: '/tools/ai-insights', icon: Sparkles, module: 'aiTools' },
      { name: 'Margin Calculator', href: '/tools/margin-calculator', icon: Calculator, module: 'aiTools' },
      { name: 'Tax Assistant', href: '/tools/tax-assistant', icon: Landmark, module: 'aiTools' },
    ];

    return rawItems.filter(item => {
      if (!item.module) return true;
      return checkPermission(item.module, 'view');
    });
  }, [isClinic, checkPermission]);

  useEffect(() => {
    setIsOpen(false);
  }, [pathname, setIsOpen]);
  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement;
    closeButton.current?.focus();
    function dismiss(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsOpen(false);
    }
    window.addEventListener('keydown', dismiss);
    return () => {
      window.removeEventListener('keydown', dismiss);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [isOpen, setIsOpen]);

  const userInitial = profile?.name ? profile.name.charAt(0).toUpperCase() : 'U';

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <button type="button" tabIndex={-1} aria-label="Dismiss workspace menu"
          className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm lg:hidden"
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* M3 Expressive Navigation Drawer */}
      <aside id="workspace-drawer" aria-label="Workspace menu" className={cn(
        "fixed inset-y-0 left-0 z-50 flex h-full w-64 flex-col bg-[#111310] text-[#EAEAE6] border-r border-white/[0.08] shadow-2xl transition-transform duration-300 ease-in-out lg:static lg:visible lg:translate-x-0",
        isOpen ? "visible translate-x-0" : "invisible -translate-x-full"
      )}>
        {/* Header */}
        <div className="flex h-20 items-center justify-between gap-1 px-5 mt-1">
          <BrandLogo variant="icon" size="sm" showText={true} href="/dashboard" />
          <button ref={closeButton} type="button" aria-label="Close workspace menu" onClick={() => setIsOpen(false)}
            className="shrink-0 rounded-lg p-2 text-zinc-300 hover:bg-white/10 lg:hidden"><X className="h-5 w-5" /></button>
        </div>

        {/* Navigation Items */}
        <div className="flex-1 overflow-y-auto py-2 layout-scrollbar">
          <nav aria-label="Workspace navigation" className="space-y-1 px-3">
            {navItems.map((item) => {
              const exactMatch = pathname === item.href || (pathname === '/' && item.name === 'Home');
              const partialMatch = pathname.startsWith(item.href + '/') && item.name !== 'Home';
              const isPurchasesPOConflict = item.href === '/purchases' && pathname.startsWith('/purchases/orders');
              const isActive = exactMatch || (partialMatch && !isPurchasesPOConflict);

              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={() => setIsOpen(false)}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    "flex items-center gap-3.5 rounded-xl px-4 py-3 min-h-[44px] text-[14px] font-heading transition-all duration-200",
                    isActive
                      ? "bg-emerald-500/10 text-emerald-400 font-bold shadow-sm"
                      : "text-zinc-400 font-medium hover:text-white hover:bg-zinc-800/50"
                  )}
                >
                  <item.icon className={cn(
                    "h-5 w-5 flex-shrink-0 transition-colors",
                    isActive ? "text-emerald-400" : "text-zinc-400 group-hover:text-white"
                  )} strokeWidth={isActive ? 2 : 1.75} />
                  <span>{item.name}</span>
                </Link>
              )
            })}
          </nav>
        </div>

        {/* Action & Utility Group */}
        <div className="p-4 space-y-4">
          {action && (
            <Link
              href={action.href}
              onClick={() => setIsOpen(false)}
              className="flex w-full items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-heading font-bold text-sm px-4 py-3 rounded-xl transition-all active:scale-[0.98] shadow-sm group min-h-[44px]"
            >
              <Plus className="h-4 w-4 stroke-[3] group-hover:scale-110 transition-transform" />
              <span>{action.label}</span>
            </Link>
          )}

          {/* M3 Hairline Divider & Utility Group */}
          <div className="pt-3 border-t border-white/[0.08] flex flex-col gap-1.5 px-2">
            {canManageTeam && (
              <Link 
                href="/settings/team" 
                onClick={() => setIsOpen(false)}
                className={cn(
                  "flex items-center gap-3 py-2 px-3 rounded-full text-[13px] font-medium transition-colors",
                  pathname.startsWith('/settings/team')
                    ? "bg-emerald-500/15 text-emerald-400 font-bold"
                    : "text-[#9A9C97] hover:text-white hover:bg-white/[0.05]"
                )}
              >
                <Users className="w-4 h-4 text-emerald-400" />
                <span>Team & Access</span>
              </Link>
            )}
            {checkPermission('settings', 'view') && (
              <Link 
                href="/settings" 
                onClick={() => setIsOpen(false)}
                className={cn(
                  "flex items-center gap-3 py-2 px-3 rounded-full text-[13px] font-medium transition-colors",
                  pathname === '/settings'
                    ? "bg-emerald-500/15 text-emerald-400 font-bold"
                    : "text-[#9A9C97] hover:text-white hover:bg-white/[0.05]"
                )}
              >
                <Settings className="w-4 h-4 text-[#9A9C97]" />
                <span>Settings</span>
              </Link>
            )}
            <Link href="/account" prefetch={false} onClick={() => setIsOpen(false)} className="flex items-center gap-3 py-2 px-3 rounded-full text-[13px] font-medium text-[#9A9C97] hover:text-white hover:bg-white/[0.05]">
              <ShieldCheck className="w-4 h-4" />
              <span>Account &amp; privacy</span>
            </Link>
            <Link href="/support" onClick={() => setIsOpen(false)} className="flex items-center gap-3 py-2 px-3 rounded-full text-[13px] font-medium text-[#9A9C97] hover:text-white hover:bg-white/[0.05] transition-colors">
              <HelpCircle className="w-4 h-4 text-[#9A9C97]" />
              <span>Support</span>
            </Link>

            {/* Logout Row with Avatar Tint Circle per Section 12 */}
            <div className="flex items-center justify-between pt-2">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-full bg-[#723600]/40 text-[#FFB871] border border-[#FF8A34]/30 flex items-center justify-center text-xs font-bold">
                  {userInitial}
                </div>
                <span className="text-xs font-medium text-[#9A9C97] truncate max-w-[100px]">{profile?.name || 'User'}</span>
              </div>
              <button
                onClick={logout}
                className="p-2 text-[#9A9C97] hover:text-red-400 hover:bg-red-500/10 rounded-full transition-colors"
                title="Logout"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
