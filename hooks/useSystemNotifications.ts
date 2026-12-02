'use client';

import { useState } from 'react';

export function useSystemNotifications() {
  const [permission, setPermission] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported');
  const requestPermission = async () => {
    try {
      setPermission(await Notification.requestPermission());
    } catch {
      setPermission('unsupported');
    }
  };
  return { permission, requestPermission };
}

export function sendSystemNotification(title: string, body: string) {
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    new Notification(title, { body, icon: '/favicon.ico' });
  } catch {
    // Some mobile browsers require a service worker for system notifications.
  }
}
