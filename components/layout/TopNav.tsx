'use client';

import { Bell, Search, Plus, Menu } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { useNotificationStore } from '@/store/useNotificationStore';
import { NotificationTray } from '@/components/ui/NotificationTray';

interface TopNavProps {
  onMenuClick: () => void;
}

export function TopNav({ onMenuClick }: TopNavProps) {
  const pathname = usePathname();
  const isDashboard = pathname === '/dashboard' || pathname === '/';
  
  const [isTrayOpen, setIsTrayOpen] = useState(false);
  const { notifications } = useNotificationStore();
  const unreadCount = notifications.filter(n => !n.isRead).length;

  return (
    <header className={`flex h-16 lg:h-20 shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#111310]/80 backdrop-blur-xl px-4 lg:px-8 relative z-30 ${isDashboard ? 'lg:hidden border-transparent' : ''}`}>

      {/* Left side: Hamburger (mobile) + Search */}
      <div className="flex items-center gap-4 flex-1 max-w-xl">
        <button
          onClick={onMenuClick}
          className="p-2 -ml-2 text-[#9A9C97] hover:text-white lg:hidden transition-colors rounded-full"
        >
          <Menu className="h-6 w-6" />
        </button>

        <div className="relative group flex-1 hidden sm:block">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-[18px] w-[18px] text-[#9A9C97] group-focus-within:text-[#54D68C] transition-colors" />
          <input
            type="text"
            placeholder="Search invoice, customer, or product..."
            className="w-full bg-[#2A2D28]/60 border border-white/[0.08] rounded-full py-2.5 pl-12 pr-6 text-sm text-[#EAEAE6] placeholder:text-[#9A9C97] focus:outline-none focus:ring-1 focus:ring-[#54D68C] focus:border-[#54D68C] transition-all font-medium"
          />
        </div>
      </div>

      {/* Right Actions */}
      {!isDashboard && (
        <div className="flex items-center gap-3 lg:gap-6 relative">
          <button 
            onClick={() => setIsTrayOpen(!isTrayOpen)}
            className="p-2 text-[#9A9C97] hover:text-white hover:bg-white/5 rounded-full transition-colors relative"
            title="Notifications"
          >
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 flex h-2 w-2 items-center justify-center rounded-full bg-[#FFB4AB] shadow-[0_0_8px_rgba(255,180,171,0.8)]"></span>
            )}
          </button>
          
          <NotificationTray isOpen={isTrayOpen} onClose={() => setIsTrayOpen(false)} />

          <Link
            href="/sales/new"
            className="flex items-center gap-2 bg-[#33D17A] hover:bg-[#33D17A]/90 text-[#062E1B] font-heading font-bold py-2.5 px-5 rounded-full transition-all shadow-md active:scale-[0.98] text-xs sm:text-sm"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span className="hidden sm:inline">New Invoice</span>
            <span className="sm:hidden text-xs">New</span>
          </Link>
        </div>
      )}
    </header>
  );
}
