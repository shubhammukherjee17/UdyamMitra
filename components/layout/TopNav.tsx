'use client';

import { Bell, Search, Plus, Menu, Sparkles } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import logo from '@/app/icon.png';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { useNotificationStore } from '@/store/useNotificationStore';
import { NotificationTray } from '@/components/ui/NotificationTray';
import { useAuth } from '@/hooks/useAuth';

interface TopNavProps {
  onMenuClick: () => void;
}

export function TopNav({ onMenuClick }: TopNavProps) {
  const pathname = usePathname();
  const { user, profile } = useAuth();
  
  const [isTrayOpen, setIsTrayOpen] = useState(false);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const { notifications } = useNotificationStore();
  const unreadCount = notifications.filter(n => !n.isRead).length;

  return (
    <header className="flex h-16 lg:h-20 shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#111310]/95 backdrop-blur-xl px-3 sm:px-6 lg:px-8 relative z-30">

      {/* Left side: Hamburger + Logo & Title (Mobile & Desktop) */}
      <div className="flex items-center gap-2.5 sm:gap-4 flex-1 max-w-xl">
        <button
          onClick={onMenuClick}
          className="p-2 -ml-1 text-[#9A9C97] hover:text-white hover:bg-white/5 lg:hidden transition-colors rounded-full"
          title="Open Menu"
        >
          <Menu className="h-5 w-5 sm:h-6 sm:w-6" />
        </button>

        {/* Brand Logo & Title on Mobile when space allows */}
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center bg-[#33D17A]/10 border border-[#33D17A]/20 shadow-[0_0_12px_rgba(51,209,122,0.15)] overflow-hidden lg:hidden">
            <Image src={logo} alt="UdyamMitra" width={28} height={28} className="object-cover" />
          </div>
          <div className="flex flex-col lg:hidden">
            <span className="font-heading font-bold text-sm tracking-tight text-white leading-tight">UdyamMitra</span>
            <span className="font-mono text-[8px] uppercase tracking-widest text-[#54D68C] font-semibold">MSME Vault</span>
          </div>
        </div>

        {/* Desktop Search Field */}
        <div className="relative group flex-1 hidden sm:block">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-[18px] w-[18px] text-[#9A9C97] group-focus-within:text-[#54D68C] transition-colors" />
          <input
            type="text"
            placeholder="Search invoice, customer, or product..."
            className="w-full bg-[#2A2D28]/60 border border-white/[0.08] rounded-full py-2.5 pl-12 pr-6 text-sm text-[#EAEAE6] placeholder:text-[#9A9C97] focus:outline-none focus:ring-1 focus:ring-[#54D68C] focus:border-[#54D68C] transition-all font-medium"
          />
        </div>
      </div>

      {/* Right Actions (Mobile & Desktop) */}
      <div className="flex items-center gap-2 sm:gap-4 relative">
        {/* Mobile Expandable Search Icon */}
        <button
          onClick={() => setIsMobileSearchOpen(!isMobileSearchOpen)}
          className="p-2 text-[#9A9C97] hover:text-white hover:bg-white/5 rounded-full sm:hidden transition-colors"
          title="Search"
        >
          <Search className="h-4 w-4" />
        </button>

        {/* Notification Bell */}
        <button 
          onClick={() => setIsTrayOpen(!isTrayOpen)}
          className="p-2 text-[#9A9C97] hover:text-white hover:bg-white/5 rounded-full transition-colors relative"
          title="Notifications"
        >
          <Bell className="h-4 w-4 sm:h-5 sm:w-5" />
          {unreadCount > 0 && (
            <span className="absolute top-1.5 right-1.5 flex h-2 w-2 items-center justify-center rounded-full bg-[#FFB4AB] shadow-[0_0_8px_rgba(255,180,171,0.8)]"></span>
          )}
        </button>
        
        <NotificationTray isOpen={isTrayOpen} onClose={() => setIsTrayOpen(false)} />

        {/* New Transaction CTA Button */}
        <Link
          href="/sales/new"
          className="flex items-center gap-1.5 bg-[#33D17A] hover:bg-[#33D17A]/90 text-[#062E1B] font-heading font-bold py-2 px-3 sm:py-2.5 sm:px-5 rounded-full transition-all shadow-md active:scale-[0.98] text-xs sm:text-sm"
        >
          <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[3]" />
          <span>New Invoice</span>
        </Link>
      </div>

      {/* Mobile Search Overlay Bar */}
      {isMobileSearchOpen && (
        <div className="absolute inset-x-0 top-0 h-16 bg-[#111310] border-b border-white/10 px-4 flex items-center gap-3 z-40 sm:hidden">
          <Search className="h-4 w-4 text-[#54D68C]" />
          <input
            type="text"
            autoFocus
            placeholder="Search invoice, customer..."
            className="flex-1 bg-transparent text-sm text-white focus:outline-none"
          />
          <button 
            onClick={() => setIsMobileSearchOpen(false)}
            className="text-xs font-bold text-[#9A9C97] hover:text-white px-2 py-1"
          >
            Close
          </button>
        </div>
      )}
    </header>
  );
}
