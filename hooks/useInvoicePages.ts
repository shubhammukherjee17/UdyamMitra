import { useEffect, useState } from 'react';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase/config';
import { invoicePage } from '@/lib/sales/invoicePage';
import { useTransactionStore } from '@/store/useTransactionStore';
import type { Transaction } from '@/types';

type Totals = { sales: number; received: number; due: number };
type Cursor = QueryDocumentSnapshot | { date: string; id: string };
type Page = { rows: Transaction[]; next?: Cursor };

async function overview<T>(businessId: string, signal: AbortSignal, term?: string, after?: Cursor): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Sign in again.');
  for (;;) {
    const response = await fetch('/api/sales/overview', {
      method: 'POST', signal,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ businessId, term, after }),
    });
    if (!response.ok) throw new Error('Sales unavailable');
    if (response.status !== 202) return response.json();
    await new Promise(resolve => setTimeout(resolve, 150));
  }
}

export function useInvoicePages() {
  const access = useTransactionStore(state => state.access);
  const businessId = access?.scope && access.scope !== 'purchases' ? access.businessId : undefined;
  const [search, setSearch] = useState('');
  const [totals, setTotals] = useState<Totals>();
  const [summaryFailed, setSummaryFailed] = useState(false);
  const [cursors, setCursors] = useState<Cursor[]>([]);
  const [result, setResult] = useState<Page>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const term = search.trim().toLowerCase();
  const cursor = cursors.at(-1);
  const waiting = !!term && !totals;

  useEffect(() => {
    if (!businessId) return;
    const controller = new AbortController();
    const { signal } = controller;
    overview<Totals>(businessId, signal).then(value => {
      if (!signal.aborted) setTotals(value);
    }).catch(() => { if (!signal.aborted) setSummaryFailed(true); });
    return () => controller.abort();
  }, [businessId, retry]);

  useEffect(() => {
    if (!businessId || waiting) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      try {
        const page = term ? await overview<Page>(businessId, signal, term, cursor)
          : await invoicePage(db, businessId, cursor as QueryDocumentSnapshot | undefined);
        if (!signal.aborted) setResult(page);
      } catch {
        if (!signal.aborted) setFailed(true);
      }
    }, term && !cursor ? 300 : 0);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [businessId, term, cursor, waiting, retry]);

  function reset(next: Cursor[]) {
    setFailed(false);
    setResult(undefined);
    setCursors(next);
  }

  return {
    rows: result?.rows ?? [], page: cursors.length, more: !!result?.next,
    move: (forward: boolean) => reset(forward && result?.next ? [...cursors, result.next] : cursors.slice(0, -1)),
    totals, summaryFailed, failed, loading: !result,
    retry: () => { setSummaryFailed(false); setFailed(false); setRetry(value => value + 1); },
    search, changeSearch: (value: string) => {
      if (value.trim().toLowerCase() !== term) reset([]);
      setSearch(value);
    },
  };
}
