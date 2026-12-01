import { create } from 'zustand';
import { workspaceRevision } from '@/lib/workspace/revision';

export type NotificationType = 'success' | 'error' | 'info' | 'warning';

export interface AppNotification {
  id: string;
  type: NotificationType;
  message: string;
  isRead: boolean;
  createdAt: number;
}

interface NotificationState {
  notifications: AppNotification[];
  addNotification: (message: string, type?: NotificationType) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  clearAll: () => void;
  resetWorkspace: () => void;
  removeNotification: (id: string) => void;
}

export const useNotificationStore = create<NotificationState>((set) => {
  const makeNotifier = (): NotificationState['addNotification'] => {
    const isCurrent = workspaceRevision.capture();
    return (message, type = 'info') => {
      if (!isCurrent()) return;
      const newNotif: AppNotification = {
        id: crypto.randomUUID(),
        type,
        message,
        isRead: false,
        createdAt: Date.now(),
      };
      set((state) => ({ notifications: [newNotif, ...state.notifications] }));
    };
  };

  return {
    notifications: [],
    addNotification: makeNotifier(),
    resetWorkspace: () => set({ notifications: [], addNotification: makeNotifier() }),
    markAsRead: (id) => set((state) => ({
      notifications: state.notifications.map((n) => n.id === id ? { ...n, isRead: true } : n),
    })),
    markAllAsRead: () => set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, isRead: true })),
    })),
    clearAll: () => set({ notifications: [] }),
    removeNotification: (id) => set((state) => ({
      notifications: state.notifications.filter((n) => n.id !== id),
    })),
  };
});
