'use client';

import { useState, useRef, useEffect, useMemo } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { postWorkspaceAI } from '@/lib/ai/client';
import { useTransactionStore } from '@/store/useTransactionStore';
import { recordedTax } from '@/lib/parties/ledger';
import { Landmark, Sparkles, Send, Loader2, ShieldCheck, Calculator } from 'lucide-react';
import NumberFlow from '@number-flow/react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';

interface ChatMessage {
  role: 'user' | 'model';
  parts: [{ text: string }];
}

function MetricCard({ title, val, subtext, icon, positive }: { title: string, val: React.ReactNode, subtext: string, icon: React.ReactNode, positive?: boolean }) {
  return (
    <div className="rounded-2xl bg-[#0A0A0A] border border-white/[0.04] p-6 shadow-sm relative overflow-hidden flex flex-col justify-between hover:bg-white/[0.02] transition-all group">
      <div className="flex items-center justify-between mb-4 border-b border-white/[0.04] pb-4">
        <h3 className="text-[10px] font-mono font-semibold uppercase tracking-[0.2em] text-zinc-500">{title}</h3>
        <div className="p-2 rounded-xl bg-white/[0.02] border border-white/[0.04] group-hover:bg-brand-primary/10 group-hover:border-brand-primary/20 transition-colors shadow-sm">
          {icon}
        </div>
      </div>
      <div>
        <div className={`text-4xl font-heading font-semibold tracking-tight ${positive ? 'text-brand-primary' : 'text-white'}`}>{val}</div>
        <p className="text-xs text-zinc-500 mt-3 font-medium">{subtext}</p>
      </div>
    </div>
  );
}

export default function TaxAssistantPage() {
  const { transactions, transactionsReady, isLoading: loading, access } = useTransactionStore();
  const { user, businessId } = useAuth();
  const complete = businessId && access?.businessId === businessId && transactionsReady && !loading &&
    (access.scope === 'owner' || access.scope === 'both');
  const tax = useMemo(() => complete ? recordedTax(transactions) : undefined, [complete, transactions]);

  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([{
    role: 'model', 
    parts: [{ text: 'Ask a general GST question. I only receive the question you send. Check the GST workspace and verify filing details with a qualified adviser.' }]
  }]);
  const [isLoading, setIsLoading] = useState(false);
  const endOfMessagesRef = useRef<HTMLDivElement>(null);

  // Scroll logic
  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMessage = input.trim();
    setInput('');
    
    const newMessages: ChatMessage[] = [...messages, { role: 'user', parts: [{ text: userMessage }] }];
    setMessages(newMessages);
    setIsLoading(true);

    try {
      const data = await postWorkspaceAI('/api/tax-assistant', user, businessId, { message: userMessage });
      setMessages(prev => [...prev, { role: 'model', parts: [{ text: data.reply }] }]);

    } catch (err) {
      if (process.env.NODE_ENV !== 'production') console.error(err);
      setMessages(prev => [...prev, { role: 'model', parts: [{
        text: err instanceof Error ? err.message : 'Tax Assistant could not generate a response.',
      }] }]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6 flex flex-col min-h-[calc(100dvh-100px)] pb-24">
      
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-heading font-semibold text-white flex items-center gap-3">
            <div className="p-2 rounded-xl bg-brand-primary/10 border border-brand-primary/20">
              <Landmark className="w-6 h-6 text-brand-primary" />
            </div>
            AI Tax Assistant
          </h1>
          <p className="text-[12px] font-mono tracking-widest uppercase font-semibold text-zinc-500 mt-2">Recorded GST · all dates · posted documents less returns</p>
        </div>
      </div>

      {tax ? <div className="grid gap-4 md:grid-cols-3">
        <MetricCard title="Sales GST" val={<NumberFlow value={tax.output} prefix="₹" />} subtext="Invoices less credit notes" icon={<Calculator />} />
        <MetricCard title="Purchase GST" val={<NumberFlow value={tax.input} prefix="₹" />} subtext="Bills less debit notes. Verify credit eligibility separately." icon={<ShieldCheck />} />
        <MetricCard title="Recorded difference" val={<NumberFlow value={tax.difference} prefix="₹" />} subtext="Sales GST less purchase GST. Actual tax due can differ." icon={<Sparkles />} />
      </div> : <p role="status">{loading ? 'Loading records…' : 'Totals unavailable. Complete sales and purchase records are required.'}</p>}

      {/* Chat Area */}
      <div className="min-h-[420px] max-h-[600px] flex-1 flex flex-col bg-[#0A0A0A] border border-white/[0.04] rounded-2xl overflow-hidden shadow-sm">
        
        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {messages.map((msg, idx) => (
            <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              
              {/* Avatar for Model */}
              {msg.role === 'model' && (
                <div className="w-8 h-8 rounded-full bg-brand-primary/10 border border-brand-primary/20 flex items-center justify-center mr-3 mt-1 shrink-0 shadow-sm">
                  <Sparkles className="w-4 h-4 text-brand-primary" />
                </div>
              )}

              <div 
                className={`max-w-[75%] px-5 py-4 text-[13px] leading-relaxed ${msg.role === 'user' ? 'bg-white/[0.04] text-white border border-white/[0.04] font-medium rounded-2xl rounded-tr-sm shadow-sm' : 'bg-transparent border border-white/[0.04] text-zinc-300 font-medium rounded-2xl rounded-tl-sm shadow-sm'}`}
                style={{ wordBreak: 'break-word' }}
              >
                {msg.role === 'user' ? (
                  <div style={{ whiteSpace: 'pre-wrap' }}>{msg.parts[0].text}</div>
                ) : (
                  <MarkdownRenderer text={msg.parts[0].text} />
                )}
              </div>
            </div>
          ))}
          
          {isLoading && (
            <div className="flex justify-start">
               <div className="w-8 h-8 rounded-full bg-brand-primary/10 border border-brand-primary/20 flex items-center justify-center mr-3 mt-1 shrink-0 shadow-sm">
                  <Sparkles className="w-4 h-4 text-brand-primary" />
               </div>
              <div className="bg-transparent border border-white/[0.04] rounded-2xl rounded-tl-sm px-5 py-4 flex items-center gap-3">
                <Loader2 className="w-4 h-4 text-brand-primary animate-spin" />
                <span className="text-xs text-brand-primary font-semibold tracking-wide">Requesting guidance…</span>
              </div>
            </div>
          )}
          <div ref={endOfMessagesRef} />
        </div>

        {/* Input Area */}
        <div className="p-4 bg-transparent border-t border-white/[0.04]">
          <p className="mb-2 text-sm text-zinc-300">Send only your question to NVIDIA. Leave out private details.</p>
          <form onSubmit={handleSend} className="relative flex items-center max-w-4xl mx-auto">
            <input
              maxLength={4_000}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              aria-label="Tax question" placeholder="Ask a general GST question…"
              className="w-full bg-[#0A0A0A] text-white text-sm border border-white/[0.04] rounded-xl pl-5 pr-14 py-4 focus:outline-none focus:border-brand-primary/30 focus:ring-1 focus:ring-brand-primary/30 placeholder:text-zinc-600 font-medium transition-all shadow-sm"
            />
            <button
              type="submit" aria-label="Send tax question"
              disabled={isLoading || !input.trim()}
              className="absolute right-3 p-2.5 bg-brand-primary hover:bg-brand-primary/90 text-black rounded-lg transition-all disabled:opacity-50 disabled:hover:bg-brand-primary flex items-center justify-center shadow-lg active:scale-95"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
          <div className="mt-3 text-center">
            <p className="text-[9px] text-zinc-600 font-mono font-semibold uppercase tracking-[0.2em]">
              AI can make mistakes. Verify before filing.
            </p>
          </div>
        </div>
      </div>
      
    </div>
  );
}
