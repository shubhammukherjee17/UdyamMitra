import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Image from 'next/image';
import logo from '@/app/icon.png';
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
  Settings,
  HelpCircle,
  Plus,
  LogOut,
  IndianRupee,
  Stethoscope,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { useMemo } from 'react';

interface SidebarProps {
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
}

export function Sidebar({ isOpen, setIsOpen }: SidebarProps) {
  const pathname = usePathname();
  const { logout, profile, isClinic } = useAuth();

  const navItems = useMemo(() => {
    return [
      { name: 'Home', href: '/dashboard', icon: Home },
      ...(isClinic ? [{ name: 'Clinic Workspace', href: '/clinic', icon: Stethoscope }] : []),
      { name: 'Sales', href: '/sales', icon: BarChart2 },
      { name: 'Purchases', href: '/purchases', icon: ShoppingCart },
      { name: 'Orders', href: '/purchases/orders', icon: ClipboardList },
      { name: 'Expenses', href: '/expenses', icon: IndianRupee },
      { name: 'Parties', href: '/parties', icon: Users },
      { name: 'Items', href: '/inventory', icon: Package },
      { name: 'Reports', href: '/reports', icon: FileText },
      { name: 'AI Insights', href: '/tools/ai-insights', icon: Sparkles },
      { name: 'Margin Calculator', href: '/tools/margin-calculator', icon: Calculator },
      { name: 'Tax Assistant', href: '/tools/tax-assistant', icon: Landmark },
    ];
  }, [isClinic]);

  useEffect(() => {
    setIsOpen(false);
  }, [pathname, setIsOpen]);

  const userInitial = profile?.name ? profile.name.charAt(0).toUpperCase() : 'U';

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/80 backdrop-blur-sm lg:hidden"
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* M3 Expressive Navigation Drawer */}
      <div className={cn(
        "fixed inset-y-0 left-0 z-50 flex h-full w-64 flex-col bg-[#111310] text-[#EAEAE6] border-r border-white/[0.08] shadow-2xl transition-transform duration-300 ease-in-out lg:static lg:translate-x-0",
        isOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        {/* Header */}
        <div className="flex h-20 items-center px-6 mt-1">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center shadow-[0_0_20px_rgba(51,209,122,0.15)] overflow-hidden bg-[#33D17A]/10 border border-[#33D17A]/20">
              <Image src={logo} alt="UdyamMitra" width={32} height={32} className="object-cover" />
            </div>
            <div className="flex flex-col">
              <span className="font-heading font-bold text-lg tracking-tight text-white leading-tight">UdyamMitra</span>
              <span className="font-mono text-[9px] uppercase tracking-widest text-[#54D68C] font-bold mt-0.5">MSME Enterprise</span>
            </div>
          </div>
        </div>

        {/* Navigation Items (M3 Expressive Pill-shaped active state & 48dp touch targets) */}
        <div className="flex-1 overflow-y-auto py-2 layout-scrollbar">
          <nav className="space-y-1 px-3">
            {navItems.map((item) => {
              const exactMatch = pathname === item.href || (pathname === '/' && item.name === 'Home');
              const partialMatch = pathname.startsWith(item.href + '/') && item.name !== 'Home';
              const isPurchasesPOConflict = item.href === '/purchases' && pathname.startsWith('/purchases/orders');
              const isActive = exactMatch || (partialMatch && !isPurchasesPOConflict);

              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={cn(
                    "flex items-center gap-3.5 rounded-full px-4 py-3 min-h-[48px] text-[14px] font-heading transition-all duration-200",
                    isActive
                      ? "bg-[#33D17A]/15 text-[#54D68C] font-bold shadow-sm"
                      : "text-[#9A9C97] font-medium hover:text-[#EAEAE6] hover:bg-white/[0.05]"
                  )}
                >
                  <item.icon className={cn(
                    "h-5 w-5 flex-shrink-0 transition-colors",
                    isActive ? "text-[#54D68C]" : "text-[#9A9C97] group-hover:text-[#EAEAE6]"
                  )} strokeWidth={isActive ? 2.5 : 2} />
                  <span>{item.name}</span>
                </Link>
              )
            })}
          </nav>
        </div>

        {/* Action & Utility Group */}
        <div className="p-4 space-y-4">
          {/* M3 Expressive Filled Primary Action Button */}
          <Link
            href="/sales/new"
            className="flex w-full items-center justify-center gap-2 bg-[#33D17A] text-[#062E1B] font-heading font-bold text-sm px-4 py-3 rounded-full hover:bg-[#33D17A]/90 transition-all active:scale-[0.98] shadow-md group min-h-[48px]"
          >
            <Plus className="h-4 w-4 stroke-[3] group-hover:scale-110 transition-transform" />
            <span>New Transaction</span>
          </Link>

          {/* M3 Hairline Divider & Utility Group */}
          <div className="pt-3 border-t border-white/[0.08] flex flex-col gap-2 px-2">
            <Link href="/settings" className="flex items-center gap-3 py-2 px-3 rounded-full text-[13px] font-medium text-[#9A9C97] hover:text-white hover:bg-white/[0.05] transition-colors">
              <Settings className="w-4 h-4 text-[#9A9C97]" />
              <span>Settings</span>
            </Link>
            <Link href="/support" className="flex items-center gap-3 py-2 px-3 rounded-full text-[13px] font-medium text-[#9A9C97] hover:text-white hover:bg-white/[0.05] transition-colors">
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
      </div>
    </>
  );
}
