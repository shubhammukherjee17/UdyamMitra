'use client';

import { Bell, Search, Plus, Menu, LogOut } from 'lucide-react';
import { useUnreadBriefings } from '@/components/dashboard/BriefingProvider';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useNotificationStore } from '@/store/useNotificationStore';
import dynamic from 'next/dynamic';
import { useAuth } from '@/hooks/useAuth';
import { workspaceCreateAction } from '@/lib/workspace/navigation';

const NotificationTray = dynamic(() => import('@/components/ui/NotificationTray').then(m => m.NotificationTray));
const GlobalSearchModal = dynamic(() => import('@/components/ui/GlobalSearchModal').then(m => m.GlobalSearchModal));

export function TopNav({ onMenuClick, menuOpen }: { onMenuClick: () => void; menuOpen: boolean }) {
  const { checkPermission, logout } = useAuth();
  const action = workspaceCreateAction(checkPermission);
  const [panel, setPanel] = useState<'search' | 'notifications'>();
  const unreadCount = useNotificationStore(state => state.notifications.filter(notification => !notification.isRead).length) + useUnreadBriefings();

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k' || event.repeat || event.isComposing) return;
      event.preventDefault();
      setPanel(current => current === 'search' ? undefined : 'search');
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  return (
    <header className="relative z-30 flex h-16 shrink-0 items-center gap-1 sm:gap-3 border-b border-white/10 bg-[#111310] px-3 sm:px-4 lg:h-20 lg:px-8">
      <button type="button" onClick={onMenuClick} aria-label="Open workspace menu" aria-expanded={menuOpen}
        aria-controls="workspace-drawer" className="shrink-0 rounded-full p-3 sm:p-2 text-zinc-300 hover:bg-white/10 lg:hidden">
        <Menu className="h-5 w-5" />
      </button>
      <button type="button" onClick={() => setPanel('search')} aria-haspopup="dialog" aria-label="Search workspace" aria-keyshortcuts="Control+K Meta+K"
        className="flex min-w-0 max-w-xl flex-1 items-center gap-2 rounded-full border border-white/10 bg-[#2A2D28]/60 px-3 min-h-11 text-left text-sm text-zinc-300 hover:border-emerald-400/50">
        <Search className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate">Search workspace</span>
        <kbd aria-hidden="true" className="hidden rounded border border-white/10 px-1.5 text-xs lg:inline">Ctrl / ⌘ K</kbd>
      </button>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <button type="button" onClick={() => setPanel('notifications')} aria-haspopup="dialog"
          aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'}
          className="relative rounded-full p-3 sm:p-2 text-zinc-300 hover:bg-white/10 hover:text-white">
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500" />}
        </button>
        {action && <Link href={action.href} className="hidden items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-black sm:flex">
          <Plus className="h-4 w-4" />{action.label}
        </Link>}
        <button type="button" aria-label="Log out" onClick={logout} className="rounded-full p-3 sm:p-2 text-zinc-300 hover:bg-white/10 sm:hidden">
          <LogOut className="h-5 w-5" />
        </button>
      </div>
      {panel === 'search' && <GlobalSearchModal onClose={() => setPanel(undefined)} />}
      {panel === 'notifications' && <NotificationTray onClose={() => setPanel(undefined)} />}
    </header>
  );
}
