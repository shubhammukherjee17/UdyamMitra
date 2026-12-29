'use client';

import dynamic from 'next/dynamic';
import { useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useTransactionStore } from '@/store/useTransactionStore';

const ChatPanel = dynamic(() => import('./ChatPanel'), {
  loading: () => <span role="status" className="fixed bottom-24 right-4 z-40 rounded-xl bg-zinc-900 p-3 text-white">Loading assistant…</span>,
});

export function ChatAssistant({ inline = false }: { inline?: boolean }) {
  const [state, setState] = useState<'unused' | 'open' | 'closed'>('unused');
  const trigger = useRef<HTMLButtonElement>(null);
  const open = state === 'open';
  return (
    <>
      <button
        ref={trigger}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Open AI Business Assistant"
        aria-label="Open AI Business Assistant"
        onClick={() => {
          const store = useTransactionStore.getState();
          if (store.access?.scope && !store.transactionsReady && !store.isLoading) void store.fetchTransactions();
          setState('open');
        }}
        className={inline ? "shrink-0 rounded-xl border border-zinc-700 p-3 text-emerald-300" : "fixed bottom-[calc(6rem+env(safe-area-inset-bottom))] right-4 lg:bottom-6 lg:right-6 z-30 p-3.5 sm:p-4 rounded-full shadow-lg bg-emerald-500 text-zinc-950 hover:bg-emerald-400 active:scale-95"}
        hidden={open}
      >
        <Sparkles className="w-5 h-5 sm:w-6 sm:h-6" />
      </button>
      {state !== 'unused' && <ChatPanel isOpen={open} close={() => {
        setState('closed');
        requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
      }} />}
    </>
  );
}
