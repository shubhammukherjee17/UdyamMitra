'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { auth } from '@/lib/firebase/config';
import type { Inbox } from '@/lib/reminders/briefing';
import type { Action } from '@/lib/reminders/briefingRunner';

type State = { inbox?: Inbox; busy: boolean; error: string; request: (action: Action, day?: string) => void };
const Context = createContext<State | null>(null);
export const useBriefings = () => useContext(Context);
export function useUnreadBriefings() {
  return useBriefings()?.inbox?.editions.filter(e => !e.read).length ?? 0;
}

export function BriefingProvider({ businessId, children }: { businessId: string; children: ReactNode }) {
  const [inbox, setInbox] = useState<Inbox>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = useRef<AbortController | null>(null);
  const request = useCallback(async (action: Action, day?: string) => {
    if (current.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    current.current = controller;
    setBusy(true);
    setError('');
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw Error();
      const response = await fetch('/api/briefing', { method: 'POST', signal,
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ businessId, action, day }) });
      if (!response.ok) throw Error();
      const value: Inbox = await response.json();
      if (!signal.aborted) setInbox(value);
    } catch {
      if (!signal.aborted) {
        setInbox(undefined);
        setError('Daily briefing unavailable. Check your access and connection.');
      }
    } finally {
      if (current.current === controller) {
        current.current = null;
        setBusy(false);
      }
    }
  }, [businessId]);

  useEffect(() => {
    let last = -1;
    const check = () => {
      const day = Math.floor((Date.now() + 19800000) / 86400000); // IST calendar day
      if (!document.hidden && last !== day && !current.current) {
        last = day;
        void request('inbox');
      }
    };
    check();
    const timer = window.setInterval(check, 60000);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      current.current?.abort();
      current.current = null;
    };
  }, [request]);
  useEffect(() => {
    if ((!inbox?.pending && !inbox?.failed) || busy) return;
    const retry = () => { if (!document.hidden) void request('inbox'); };
    const timer = window.setInterval(retry, inbox.pending ? 5000 : 900000);
    document.addEventListener('visibilitychange', retry);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', retry);
    };
  }, [inbox, busy, request]);
  return <Context.Provider value={{ inbox, busy, error, request }}>{children}</Context.Provider>;
}
