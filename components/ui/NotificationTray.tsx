'use client';

import { Bell, CheckCircle2, AlertTriangle, Info, XCircle, X, Check, Trash2 } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { useNotificationStore } from '@/store/useNotificationStore';
import { WorkspaceDialog } from '@/components/ui/WorkspaceDialog';
import { useSystemNotifications } from '@/hooks/useSystemNotifications';
import { usePermission } from '@/hooks/useAuth';
import { useBriefings, useUnreadBriefings } from '@/components/dashboard/BriefingProvider';
import Link from 'next/link';

const icons = { success: CheckCircle2, error: XCircle, warning: AlertTriangle, info: Info };
const colors = { success: 'text-emerald-400', error: 'text-red-400', warning: 'text-amber-400', info: 'text-sky-400' };
const buttonClass = 'rounded-lg p-2 text-zinc-300 hover:bg-white/10 focus-visible:bg-white/10';

export function NotificationTray({ onClose }: { onClose: () => void }) {
  const { notifications, markAsRead, markAllAsRead, clearAll, removeNotification } = useNotificationStore();
  const briefing = useBriefings();
  const unread = useUnreadBriefings();
  const unreadCount = unread + notifications.filter(notification => !notification.isRead).length;
  const { permission, requestPermission } = useSystemNotifications();
  const sales = usePermission('sales');
  const inventory = usePermission('inventory');

  return (
    <WorkspaceDialog label="Notifications" onClose={onClose}
      className="fixed left-auto right-3 top-16 bottom-auto m-0 w-[calc(100%_-_1.5rem)] max-w-sm overflow-hidden rounded-2xl border border-white/15 bg-[#111310] text-white shadow-2xl backdrop:bg-black/25 lg:right-8 lg:top-20">
      <div className="flex items-center gap-2 border-b border-white/10 p-3">
        <h2 className="mr-auto px-1 text-sm font-semibold">Notifications</h2>
        {unreadCount > 0 && <span role="status" className="text-xs text-emerald-300">{unreadCount} unread</span>}
        {!!notifications.length && <button type="button" aria-label="Clear all notifications" className={buttonClass} onClick={clearAll}><Trash2 className="h-4 w-4" /></button>}
        <button type="button" autoFocus aria-label="Close notifications" className={buttonClass} onClick={onClose}><X className="h-5 w-5" /></button>
      </div>
      {briefing && <Link href="/dashboard#briefing" onClick={onClose} className="block border-b border-white/10 px-4 py-3 text-sm font-semibold text-emerald-300">Daily briefing{unread ? ' · ' + unread + ' unread' : ''}</Link>}
      {(sales || inventory) && <div className="border-b border-white/10 px-4 py-3">
        <Link href="/reminders" onClick={onClose} className="text-sm font-semibold text-emerald-300 underline">Scheduled reminders</Link>
      </div>}
      <div className="max-h-[60dvh] overflow-y-auto">
        {!notifications.length && !unread ? <p className="flex items-center justify-center gap-2 p-8 text-sm text-zinc-400"><Bell className="h-4 w-4" />You’re all caught up.</p> :
          <ul className="divide-y divide-white/10">{notifications.map(notification => {
            const Icon = icons[notification.type];
            return <li key={notification.id} className="flex items-start gap-2 p-3">
              <Icon aria-hidden="true" className={`mt-1 h-4 w-4 shrink-0 ${colors[notification.type]}`} />
              <div className="min-w-0 flex-1">
                <p className={`break-words text-sm ${notification.isRead ? 'text-zinc-300' : 'font-semibold text-white'}`}>{notification.message}</p>
                <p className="text-xs text-zinc-400">{formatDistanceToNow(notification.createdAt, { addSuffix: true })}</p>
              </div>
              {!notification.isRead && <button type="button" aria-label={`Mark as read: ${notification.message}`} className={buttonClass} onClick={() => markAsRead(notification.id)}><Check className="h-4 w-4" /></button>}
              <button type="button" aria-label={`Dismiss: ${notification.message}`} className={buttonClass} onClick={() => removeNotification(notification.id)}><X className="h-4 w-4" /></button>
            </li>;
          })}</ul>}
      </div>
      {unreadCount > 0 && <div className="border-t border-white/10 p-3 text-center">
        <button type="button" className="text-sm text-emerald-300 underline" onClick={markAllAsRead}>Mark all as read</button>
      </div>}
      {permission === 'default' && <div className="border-t border-white/10 p-3 text-center">
        <button type="button" className="text-sm text-zinc-300 underline" onClick={requestPermission}>Enable browser alerts</button>
      </div>}
    </WorkspaceDialog>
  );
}
