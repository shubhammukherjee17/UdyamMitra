'use client';

import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, X, ArrowRight } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useTransactionStore } from '@/store/useTransactionStore';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { searchWorkspace } from '@/lib/workspace/search';
import { WorkspaceDialog } from '@/components/ui/WorkspaceDialog';

type SearchResult = { id: string; label: string; detail?: string; href: string };

function Results({ heading, results, onClose }: { heading: string; results: SearchResult[]; onClose: () => void }) {
  if (!results.length) return null;
  return <section className="space-y-1">
    <h3 className="px-2 text-xs font-semibold text-emerald-300">{heading}</h3>
    <ul>{results.map(result => <li key={result.id}>
      <Link href={result.href} onClick={onClose} className="flex items-center gap-3 rounded-xl p-3 hover:bg-white/5 focus-visible:bg-white/10">
        <div className="min-w-0 flex-1">
          <p className="break-words text-sm font-semibold text-white">{result.label}</p>
          {result.detail && <p className="break-words text-xs text-zinc-400">{result.detail}</p>}
        </div>
        <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 text-zinc-400" />
      </Link>
    </li>)}</ul>
  </section>;
}

export function GlobalSearchModal({ onClose }: { onClose: () => void }) {
  const { businessId, checkPermission } = useAuth();
  const { transactions, transactionsReady, access, isLoading: loadingTransactions, fetchTransactions } = useTransactionStore();
  const { parties, items, dataReady, isLoading: loadingMaster, businessId: masterBusinessId, fetchData } = useMasterDataStore();
  const [query, setQuery] = useState('');
  const sales = checkPermission('sales');
  const purchases = checkPermission('purchases');
  const partyAccess = checkPermission('parties');
  const inventory = checkPermission('inventory');
  const editParties = checkPermission('parties', 'edit');
  const editInventory = checkPermission('inventory', 'edit');
  const transactionDataReady = transactionsReady && access?.businessId === businessId;
  const masterReady = dataReady && masterBusinessId === businessId;
  const needsTransactions = sales || purchases;
  useEffect(() => {
    const store = useTransactionStore.getState();
    if (needsTransactions && !store.transactionsReady) void store.fetchTransactions();
  }, [needsTransactions]);
  const needsMaster = partyAccess || inventory;
  const loading = needsTransactions && loadingTransactions || needsMaster && loadingMaster;
  const failed = needsTransactions && !transactionDataReady && !loadingTransactions ||
    needsMaster && !masterReady && !loadingMaster;

  const deferred = useDeferredValue(query);
  const matches = useMemo(() => searchWorkspace(deferred, {
    invoices: transactions, parties, items, sales: sales && transactionDataReady, purchases: purchases && transactionDataReady,
    partyAccess: partyAccess && masterReady, inventory: inventory && masterReady, editParties, editInventory,
  }), [deferred, transactions, parties, items, sales, purchases, transactionDataReady, partyAccess, inventory, masterReady, editParties, editInventory]);
  const updating = query !== deferred;
  const results = updating ? { invoices: [], parties: [], items: [] } : matches;
  const resultCount = results.invoices.length + results.parties.length + results.items.length;

  return (
    <WorkspaceDialog label="Search workspace" onClose={onClose}
      className="fixed inset-x-0 top-[min(12vh,5rem)] bottom-auto mx-auto my-0 w-[calc(100%_-_2rem)] max-w-2xl overflow-hidden rounded-2xl border border-white/15 bg-[#111310] text-white shadow-2xl backdrop:bg-black/65">
      <div className="flex items-center gap-3 border-b border-white/10 p-4">
        <Search aria-hidden="true" className="h-5 w-5 shrink-0 text-emerald-400" />
        <input aria-label="Search invoices, parties, or items" type="search" autoFocus value={query} maxLength={200}
          onChange={event => setQuery(event.target.value)} placeholder="Search invoices, parties, or items"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
        <button type="button" aria-label="Close search" onClick={onClose} className="rounded-lg p-2 text-zinc-400 hover:bg-white/10 hover:text-white"><X className="h-5 w-5" /></button>
      </div>
      <div className="max-h-[65dvh] space-y-4 overflow-y-auto p-4">
        {!query.trim() && <p className="p-4 text-center text-sm text-zinc-400">Enter an invoice number, party name, or item name.</p>}
        {query.trim() && loading && <p role="status" className="text-sm text-zinc-400">Loading workspace records…</p>}
        {query.trim() && failed && <div className="flex flex-wrap items-center gap-2 text-sm text-amber-200">
          <p role="status">Some workspace records could not be loaded.</p>
          <button type="button" className="underline" onClick={() => {
            if (needsTransactions && !transactionDataReady) void fetchTransactions();
            if (needsMaster && !masterReady) void fetchData();
          }}>Retry search data</button>
        </div>}
        {query.trim() && !updating && !loading && !failed && !resultCount && <p role="status" className="p-4 text-center text-sm text-zinc-400">No results for “{query.trim()}”.</p>}
        <Results heading="Invoices and bills" onClose={onClose} results={results.invoices.map(({ row, href }) => ({ id: row.id, label: row.number || row.id, detail: row.partyName, href }))} />
        <Results heading="Parties" onClose={onClose} results={results.parties.map(({ row, href }) => ({ id: row.id, label: row.name || row.id, detail: row.phone || row.email, href }))} />
        <Results heading="Items" onClose={onClose} results={results.items.map(({ row, href }) => ({ id: row.id, label: row.name || row.id, detail: row.description, href }))} />
      </div>
    </WorkspaceDialog>
  );
}
