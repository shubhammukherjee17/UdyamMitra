import { useEffect, useState } from 'react';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase/config';
import { invoicePage, orderPage } from '@/lib/sales/invoicePage';
import { useTransactionStore } from '@/store/useTransactionStore';
import type { Transaction } from '@/types';

type PurchaseTotals = { net: number; tax: number; due: number; vendors: { id: string; name: string; amount: number }[] };
type Totals = { sales: number; received: number; due: number };
type Cursor = QueryDocumentSnapshot | { date: string; id: string };
type Page = { rows: Transaction[]; next?: Cursor };

async function overview<T>(purchases: boolean, businessId: string, signal: AbortSignal, term?: string, after?: Cursor, exact = false, onIndexing?: () => void): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Sign in again.');
  for (;;) {
    const response = await fetch(purchases ? '/api/purchases/overview' : '/api/sales/overview', {
      method: 'POST', signal,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ businessId, term, after, ...(term ? { compact: true, exact } : {}) }),
    });
    if (!response.ok) throw new Error('Sales unavailable');
    if (response.status !== 202) return response.json();
    if (signal.aborted) throw signal.reason;
    onIndexing?.();
    await new Promise(resolve => setTimeout(resolve, 150));
  }
}

export function useInvoicePages<P extends 'sales' | 'purchases' | 'orders' = 'sales'>(module?: P) {
  const purchases = module === 'purchases' || module === 'orders';
  const orders = module === 'orders';
  type Summary = P extends 'purchases' ? PurchaseTotals : Totals;
  const access = useTransactionStore(state => state.access);
  const businessId = access?.scope && access.scope !== (purchases ? 'sales' : 'purchases') ? access.businessId : undefined;
  const [search, setSearch] = useState('');
  const [exact, setExact] = useState(false);
  const [totals, setTotals] = useState<Summary>();
  const [summaryFailed, setSummaryFailed] = useState(false);
  const [cursors, setCursors] = useState<Cursor[]>([]);
  const [indexing, setIndexing] = useState(false);
  const [result, setResult] = useState<Page>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const term = search.normalize('NFC').trim().toLowerCase();
  const numberOnly = !!term && exact;
  const cursor = cursors.at(-1);
  // After a totals failure the authorized search endpoint can still serve results.
  const waiting = !orders && !!term && !totals && !summaryFailed;

  useEffect(() => {
    if (!businessId || orders) return;
    const controller = new AbortController();
    const { signal } = controller;
    overview<Summary>(purchases, businessId, signal).then(value => {
      if (!signal.aborted) setTotals(value);
    }).catch(() => { if (!signal.aborted) setSummaryFailed(true); });
    return () => controller.abort();
  }, [businessId, retry, purchases, orders]);

  useEffect(() => {
    if (!businessId || waiting) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      try {
        const page = orders ? await orderPage(db, businessId, term, signal, cursor as QueryDocumentSnapshot | undefined)
          : term ? await overview<Page>(purchases, businessId, signal, term, cursor, numberOnly, () => setIndexing(true))
          : await invoicePage(db, businessId, cursor as QueryDocumentSnapshot | undefined, purchases ? 'purchase_invoice' : 'sale_invoice');
        if (!signal.aborted) setResult(page);
      } catch {
        if (!signal.aborted) setFailed(true);
      }
    }, term && !cursor ? (purchases ? 300 : 180) : 0);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [businessId, term, cursor, waiting, retry, purchases, orders, numberOnly]);

  function reset(next: Cursor[]) {
    setFailed(false);
    setIndexing(false);
    setResult(undefined);
    setCursors(next);
  }

  return {
    businessId, exact, toggleExact: () => {
      if (term) reset([]);
      setExact(value => !value);
    },
    rows: result?.rows ?? [], page: cursors.length, more: !!result?.next,
    move: (forward: boolean) => reset(forward && result?.next ? [...cursors, result.next] : cursors.slice(0, -1)),
    totals, summaryFailed, failed, indexing: indexing && !result && !failed, loading: !result,
    retry: () => { setSummaryFailed(false); setFailed(false); setRetry(value => value + 1); },
    search, changeSearch: (value: string) => {
      if (value.normalize('NFC').trim().toLowerCase() !== term) reset([]);
      setSearch(value);
    },
  };
}
