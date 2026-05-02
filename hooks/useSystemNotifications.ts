'use client';

import { useEffect, useState } from 'react';

export function useSystemNotifications() {
  const [permission, setPermission] = useState<NotificationPermission>('default');

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPermission(Notification.permission);
      
      // Request permission on mount if we haven't asked yet
      if (Notification.permission === 'default') {
        Notification.requestPermission().then((status) => {
          setPermission(status);
        });
      }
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
