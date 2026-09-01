'use client';

import { useState, useEffect, useMemo } from 'react';
import { useTransactionStore } from '@/store/useTransactionStore';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { Search, X, FileText, Users, Package, ArrowRight } from 'lucide-react';
import { useRouter } from 'next/navigation';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function GlobalSearchModal({ isOpen, onClose }: GlobalSearchModalProps) {
  const router = useRouter();
  const { transactions } = useTransactionStore();
  const { parties, items } = useMasterDataStore();

  const [query, setQuery] = useState('');

  // Keyboard shortcut listener (Cmd+K or Ctrl+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        if (isOpen) onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const searchResults = useMemo(() => {
    if (!query.trim()) return { invoices: [], parties: [], items: [] };

    const q = query.toLowerCase();

    const matchingTx = transactions.filter(t =>
      t.number.toLowerCase().includes(q) ||
      t.partyName.toLowerCase().includes(q)
    ).slice(0, 5);

    const matchingParties = parties.filter(p =>
      p.name.toLowerCase().includes(q) ||
      p.phone?.includes(q) ||
      p.gstin?.toLowerCase().includes(q)
    ).slice(0, 5);

    const matchingItems = items.filter(i =>
      i.name.toLowerCase().includes(q) ||
      i.description?.toLowerCase().includes(q)
    ).slice(0, 5);

    return { invoices: matchingTx, parties: matchingParties, items: matchingItems };
  }, [query, transactions, parties, items]);

  if (!isOpen) return null;

  const navigateTo = (path: string) => {
    router.push(path);
    onClose();
  };

  const totalResults = searchResults.invoices.length + searchResults.parties.length + searchResults.items.length;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-black/70 backdrop-blur-md animate-fade-in">
      <div className="bg-[#111310] border border-white/10 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col">
        {/* Search Input Bar */}
        <div className="p-4 border-b border-white/[0.08] flex items-center gap-3">
          <Search className="w-5 h-5 text-[#54D68C] shrink-0" />
          <input
            type="text"
            autoFocus
            placeholder="Search anything (Invoices, Customers, Vendors, Products)..."
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="w-full bg-transparent text-white text-sm font-medium focus:outline-none placeholder:text-zinc-500"
          />
          <button onClick={onClose} className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-white/5">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Results Container */}
        <div className="p-4 max-h-[60vh] overflow-y-auto space-y-5 layout-scrollbar">
          {!query.trim() ? (
            <div className="py-8 text-center text-zinc-500 text-xs font-mono uppercase tracking-widest">
              Type to search across invoices, parties, & catalog items
            </div>
          ) : totalResults === 0 ? (
            <div className="py-8 text-center text-zinc-500 text-sm">
              No results found matching &quot;{query}&quot;
            </div>
          ) : (
            <>
              {/* Transactions Section */}
              {searchResults.invoices.length > 0 && (
                <div>
                  <h4 className="text-[10px] font-mono uppercase font-bold tracking-widest text-[#54D68C] mb-2 px-2">
                    Invoices & Bills ({searchResults.invoices.length})
                  </h4>
                  <div className="space-y-1">
                    {searchResults.invoices.map(t => (
                      <button
                        key={t.id}
                        onClick={() => navigateTo(t.type === 'sale_invoice' ? `/sales/${t.id}` : `/purchases`)}
                        className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-white/[0.04] transition-colors group text-left"
                      >
                        <div className="flex items-center gap-3">
                          <FileText className="w-4 h-4 text-blue-400" />
                          <div>
                            <p className="text-xs font-bold text-white group-hover:text-[#54D68C] transition-colors">{t.number}</p>
                            <p className="text-[10px] text-zinc-400">{t.partyName} • ₹{t.grandTotal.toFixed(2)}</p>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-zinc-600 group-hover:text-white transition-colors" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Parties Section */}
              {searchResults.parties.length > 0 && (
                <div>
                  <h4 className="text-[10px] font-mono uppercase font-bold tracking-widest text-blue-400 mb-2 px-2">
                    Parties & Accounts ({searchResults.parties.length})
                  </h4>
                  <div className="space-y-1">
                    {searchResults.parties.map(p => (
                      <button
                        key={p.id}
                        onClick={() => navigateTo(`/parties/${p.id}`)}
                        className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-white/[0.04] transition-colors group text-left"
                      >
                        <div className="flex items-center gap-3">
                          <Users className="w-4 h-4 text-amber-400" />
                          <div>
                            <p className="text-xs font-bold text-white group-hover:text-[#54D68C] transition-colors">{p.name}</p>
                            <p className="text-[10px] text-zinc-400">{p.type.toUpperCase()} • {p.phone || p.email}</p>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-zinc-600 group-hover:text-white transition-colors" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Items Section */}
              {searchResults.items.length > 0 && (
                <div>
                  <h4 className="text-[10px] font-mono uppercase font-bold tracking-widest text-purple-400 mb-2 px-2">
                    Products & Catalog ({searchResults.items.length})
                  </h4>
                  <div className="space-y-1">
                    {searchResults.items.map(i => (
                      <button
                        key={i.id}
                        onClick={() => navigateTo(`/inventory/${i.id}`)}
                        className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-white/[0.04] transition-colors group text-left"
                      >
                        <div className="flex items-center gap-3">
                          <Package className="w-4 h-4 text-emerald-400" />
                          <div>
                            <p className="text-xs font-bold text-white group-hover:text-[#54D68C] transition-colors">{i.name}</p>
                            <p className="text-[10px] text-zinc-400">Stock: {i.currentStock} {i.unit} • Price: ₹{i.salePrice}</p>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-zinc-600 group-hover:text-white transition-colors" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
