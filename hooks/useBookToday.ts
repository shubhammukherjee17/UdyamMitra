'use client';

import { useEffect, useState } from 'react';
import { bookToday } from '@/lib/parties/ledger';

// Refresh only at the IST date boundary or when a sleeping tab becomes visible.
export function useBookToday() {
  const [today, setToday] = useState(() => bookToday());
  useEffect(() => {
    let timer: number;
    function schedule() {
      window.clearTimeout(timer);
      const day = bookToday();
      setToday(day);
      const next = Date.parse(day + 'T00:00:00+05:30') + 86400000;
      timer = window.setTimeout(schedule, Math.max(100, next - Date.now()));
    }
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, []);
  return today;
}
