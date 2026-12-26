import { useEffect, useMemo, useState } from 'react';
import { where, type QueryDocumentSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import { getCollection } from '@/lib/firebase/firestore';
import { INVOICE_PAGE_SIZE, invoicePage } from '@/lib/sales/invoicePage';
import { useTransactionStore } from '@/store/useTransactionStore';
import type { Transaction } from '@/types';

type Page = Awaited<ReturnType<typeof invoicePage>>;
const empty: Transaction[] = [];

export function useInvoicePages() {
  const { access, transactions, transactionsReady } = useTransactionStore();
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [history, setHistory] = useState<Transaction[]>();
  const [index, setIndex] = useState(0);
  const [cursors, setCursors] = useState<QueryDocumentSnapshot[]>([]);
  const [result, setResult] = useState<Page>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const term = search.trim().toLowerCase();
  const full = transactionsReady ? transactions : history;
  const needsHistory = expanded || !!term;
  const cursor = cursors.at(-1);

  useEffect(() => {
    if (full || !access?.scope || access.scope === 'purchases') return;
    let current = true;
    const timer = setTimeout(async () => {
      try {
        if (needsHistory) {
          const records = await getCollection<Transaction>(`businesses/${access.businessId}/transactions`,
            [where('type', 'in', ['sale_invoice', 'sales_credit_note'])]);
          // Match the descending date and document ID of the Firestore cursor.
          if (current) setHistory(records.sort((a, b) => {
            const left = a.date ?? '', right = b.date ?? '';
            if (left !== right) return left < right ? 1 : -1;
            return a.id === b.id ? 0 : a.id < b.id ? 1 : -1;
          }));
        } else {
          const page = await invoicePage(db, access.businessId, cursor);
          if (current) setResult(page);
        }
      } catch {
        if (current) setFailed(true);
      }
    }, needsHistory && !expanded ? 300 : 0);
    return () => { current = false; clearTimeout(timer); };
  }, [access, full, cursor, needsHistory, expanded, retry]);

  const invoices = useMemo(() => full?.filter(row => row.type === 'sale_invoice') ?? empty, [full]);
  const matches = useMemo(() => term ? invoices.filter(row =>
    row.partyName?.toLowerCase().includes(term) || row.number?.toLowerCase().includes(term)) : invoices,
  [invoices, term]);
  const page = full ? index : cursors.length;
  const move = (forward: boolean) => {
    if (full) setIndex(index + (forward ? 1 : -1));
    else {
      setResult(undefined);
      setCursors(forward && result?.next ? [...cursors, result.next] : cursors.slice(0, -1));
    }
  };
  return {
    rows: full ? matches.slice(page * INVOICE_PAGE_SIZE, (page + 1) * INVOICE_PAGE_SIZE) : result?.rows ?? empty,
    page, move, more: full ? matches.length > (page + 1) * INVOICE_PAGE_SIZE : !!result?.next,
    full, failed: failed && !full, loading: !full && (needsHistory || !result),
    retry: () => { setFailed(false); setRetry(retry + 1); },
    expand: () => { setFailed(false); setExpanded(true); setIndex(page); },
    search, changeSearch: (value: string) => { setIndex(0); setSearch(value); },
  };
}
