'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, BarChart2, ShoppingCart, Package, Menu } from 'lucide-react';
import { cn } from '@/lib/utils';

interface BottomNavProps {
  onMenuClick: () => void;
}

const bottomNavItems = [
  { name: 'Home', href: '/dashboard', icon: Home },
  { name: 'Sales', href: '/sales', icon: BarChart2 },
  { name: 'Purchases', href: '/purchases', icon: ShoppingCart },
  { name: 'Items', href: '/inventory', icon: Package },
];

export function BottomNav({ onMenuClick }: BottomNavProps) {
  const pathname = usePathname();

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 bg-[#111310]/95 backdrop-blur-xl border-t border-white/[0.08] lg:hidden px-2 py-1.5 shadow-2xl">
      <nav className="flex items-center justify-around max-w-md mx-auto">
        {bottomNavItems.map((item) => {
          const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));
          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "flex flex-col items-center justify-center gap-1 py-1 px-3 min-h-[48px] rounded-full transition-all duration-200",
                isActive
                  ? "bg-[#33D17A]/15 text-[#54D68C] font-bold"
                  : "text-[#9A9C97] hover:text-[#EAEAE6]"
              )}
            >
              <item.icon className={cn("w-5 h-5", isActive ? "text-[#54D68C]" : "text-[#9A9C97]")} strokeWidth={isActive ? 2.5 : 2} />
              <span className="text-[10px] font-heading leading-none">{item.name}</span>
            </Link>
          );
        })}

        {/* More button to open full Navigation Drawer */}
        <button
          onClick={onMenuClick}
          className="flex flex-col items-center justify-center gap-1 py-1 px-3 min-h-[48px] rounded-full text-[#9A9C97] hover:text-[#EAEAE6] transition-all duration-200"
        >
          <Menu className="w-5 h-5 text-[#9A9C97]" strokeWidth={2} />
          <span className="text-[10px] font-heading leading-none">More</span>
        </button>
      </nav>
    </div>
  );
}
