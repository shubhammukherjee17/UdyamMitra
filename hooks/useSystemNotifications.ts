'use client';

import { useEffect, useState } from 'react';

export function useSystemNotifications() {
  const [permission, setPermission] = useState<NotificationPermission>('default');

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;

    if (Notification.permission === 'default') {
      Notification.requestPermission().then((status) => {
        setPermission(status);
      });
    } else {
      // Defer state update to next microtask to prevent synchronous cascading render in effect
      Promise.resolve().then(() => {
        setPermission(Notification.permission);
      });
    }
  }, []);

  return { permission };
}

// Utility to fire a system notification from anywhere (e.g., Zustand stores)
export const sendSystemNotification = (title: string, body: string) => {
  if (typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'granted') {
      new Notification(title, {
        body,
        icon: '/favicon.ico', // fallback icon
      });
    }
  }
};
