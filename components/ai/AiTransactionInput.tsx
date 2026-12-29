'use client';

import { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { postWorkspaceAI } from '@/lib/ai/client';
import type { transactionResult } from '@/lib/ai/results';
import { workspaceRevision } from '@/lib/workspace/revision';
import { Sparkles, Loader2, ArrowRight } from 'lucide-react';
import type { z } from 'zod';

export function AiTransactionInput() {
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [suggestion, setSuggestion] = useState<z.output<typeof transactionResult>>();
  const [error, setError] = useState('');
  const { user, businessId } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !businessId || loading) return;

    const isCurrent = workspaceRevision.capture();
    setLoading(true);
    setSuggestion(undefined);
    setError('');
    try {
      const { result } = await postWorkspaceAI('/api/ai/extract-transaction', user, businessId, { text });
      if (isCurrent()) setSuggestion(result);
    } catch (error) {
      if (isCurrent()) setError(error instanceof Error ? error.message : 'Could not extract a transaction suggestion.');
    } finally {
      if (isCurrent()) setLoading(false);
    }
  };

  return (
    <div className="mb-6 space-y-2">
      <form onSubmit={handleSubmit} className="relative w-full">
        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
          <Sparkles className="h-4 w-4 text-emerald-500" />
        </div>
        <input
          maxLength={4_000}
          type="text"
          value={text}
          onChange={(e) => { setText(e.target.value); setSuggestion(undefined); setError(''); }}
          disabled={loading}
          className="block w-full pl-10 pr-12 py-3 bg-zinc-900 border border-zinc-800 rounded-xl text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/40 transition-all shadow-sm text-sm font-medium"
          placeholder="Type a transaction: 'Paid ₹500 to Swiggy for lunch via UPI'..."
        />
        <div className="absolute inset-y-0 right-0 pr-2 flex items-center">
          <button
            type="submit"
            aria-label="Extract transaction suggestion"
            disabled={loading || !text.trim()}
            className="p-1.5 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 rounded-lg transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowRight className="h-4 w-4" />
            )}
          </button>
        </div>
      </form>
      <p className="text-xs text-zinc-400">Submitting sends this text to NVIDIA for a suggestion. Omit private details.</p>
      {suggestion && <div role="status" className="rounded-lg border border-zinc-800 p-3 text-sm text-zinc-200">
        <p>{suggestion.type === 'income' ? 'Suggested income' : 'Suggested expense'} · ₹{suggestion.amount.toFixed(2)}{suggestion.category && ` · ${suggestion.category}`}</p>
        <p className="mt-1 text-zinc-400">Confirm the party and details in the transaction form before recording it.</p>
      </div>}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    </div>
  );
}
