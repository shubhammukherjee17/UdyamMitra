'use client';

import { Bell, Search, Plus, Menu, LogOut } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { useNotificationStore } from '@/store/useNotificationStore';
import { NotificationTray } from '@/components/ui/NotificationTray';
import { GlobalSearchModal } from '@/components/ui/GlobalSearchModal';
import { useAuth } from '@/hooks/useAuth';

interface TopNavProps {
  onMenuClick: () => void;
}

export function TopNav({ onMenuClick }: TopNavProps) {
  const pathname = usePathname();
  const { logout } = useAuth();
  
  const [isTrayOpen, setIsTrayOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const { notifications } = useNotificationStore();
  const unreadCount = notifications.filter(n => !n.isRead).length;

  return (
    <header className="flex h-16 lg:h-20 shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#111310]/95 backdrop-blur-xl px-4 lg:px-8 relative z-30">

      {/* Left side: Hamburger (Mobile) + Search Bar */}
      <div className="flex items-center gap-3 flex-1 max-w-xl">
        <button
          onClick={onMenuClick}
          className="p-2 -ml-2 text-[#9A9C97] hover:text-white hover:bg-white/5 lg:hidden transition-colors rounded-full flex-shrink-0"
          title="Open Menu"
        >
          <Menu className="h-5 w-5 sm:h-6 sm:w-6" />
        </button>

        {/* Search Field Trigger */}
        <div 
          onClick={() => setIsSearchOpen(true)}
          className="relative group flex-1 cursor-pointer"
        >
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9A9C97] group-hover:text-[#54D68C] transition-colors" />
          <input
            type="text"
            readOnly
            placeholder="Search invoice, customer, or item (Cmd + K)..."
            className="w-full bg-[#2A2D28]/60 border border-white/[0.08] rounded-full py-2 pl-10 pr-4 text-xs sm:text-sm text-[#EAEAE6] placeholder:text-[#9A9C97] cursor-pointer hover:border-[#54D68C]/50 transition-all font-medium"
          />
        </div>
      </div>

      <GlobalSearchModal isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />

      {/* Right side: Mobile Logout Button | Desktop Actions */}
      <div className="flex items-center gap-3 sm:gap-4 relative ml-3">
        {/* Mobile View: Clean Logout Button */}
        <button
          onClick={logout}
          className="flex sm:hidden items-center gap-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 px-3 py-1.5 rounded-full text-xs font-bold transition-all active:scale-[0.98] flex-shrink-0"
          title="Logout"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Logout</span>
        </button>

        {/* Desktop View: Notifications & New Invoice CTA */}
        <div className="hidden sm:flex items-center gap-4">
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
            className="flex items-center gap-2 bg-[#33D17A] hover:bg-[#33D17A]/90 text-[#062E1B] font-heading font-bold py-2.5 px-5 rounded-full transition-all shadow-md active:scale-[0.98] text-sm"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>New Invoice</span>
          </Link>
        </div>
      </div>
    </header>
  );
}

