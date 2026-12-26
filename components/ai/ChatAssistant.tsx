'use client';

import { useState, useRef, useEffect } from 'react';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { usePartyBalances } from '@/hooks/usePartyBalances';
import { useTransactionStore } from '@/store/useTransactionStore';
import { useAuth } from '@/hooks/useAuth';
import { postWorkspaceAI } from '@/lib/ai/client';
import { Sparkles, X, Send, Loader2, Copy, Check, MessageSquare } from 'lucide-react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { stripModelThinking } from '@/lib/ai/reply';
import { processLocalQuery, BusinessContext } from '@/lib/ai/localChatEngine';

interface ChatMessage {
  role: 'user' | 'model';
  parts: [{ text: string }];
}

const QUICK_SUGGESTIONS = [
  { label: '💰 Who owes me?', query: 'Who owes me money?' },
  { label: '💳 Who do I owe?', query: 'Who do I owe money to?' },
  { label: '📦 Low stock alert', query: 'Which items are low in stock?' },
  { label: '📊 Sales overview', query: 'What are my total sales?' },
  { label: '🧾 GST guide', query: 'What are the GST tax slabs and filing dates?' },
];

export function ChatAssistant() {
  const [isOpen, setIsOpen] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'model',
      parts: [
        {
          text: `**Namaste! 🙏** I am your **UdyamMitra AI Assistant**.

I can instantly analyze your business balances, calculate sales, alert you on low stock, draft polite WhatsApp payment reminders, or guide you on GST rules.

Tap any suggestion below or ask a question!`
        }
      ]
    }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const endOfMessagesRef = useRef<HTMLDivElement>(null);

  // App Data for Context
  const items = useMasterDataStore((state) => state.items);
  const { parties } = usePartyBalances(isOpen);
  const { transactions, transactionsReady, access, fetchTransactions } = useTransactionStore();
  const { profile, user, businessId } = useAuth();

  // Auto-scroll on new messages
  useEffect(() => {
    if (isOpen) {
      endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, isLoading]);

  const handleCopy = (text: string, idx: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 2000);
  };

  const executeSend = async (userMessage: string) => {
    if (!userMessage.trim() || isLoading) return;
    if (access?.scope && !transactionsReady) {
      setMessages(prev => [...prev, { role: 'model', parts: [{ text: 'Loading your ledger. Please retry your question shortly.' }] }]);
      if (!useTransactionStore.getState().isLoading) void fetchTransactions();
      return;
    }

    setInput('');

    // Add User Message to UI instantly
    const newMessages: ChatMessage[] = [
      ...messages,
      { role: 'user', parts: [{ text: userMessage.trim() }] }
    ];
    setMessages(newMessages);
    setIsLoading(true);

    // Build rich business context
    const context: BusinessContext = {
      totalParties: parties.length,
      parties: parties.filter(p => p.balanceAvailable).map(p => ({
        id: p.id,
        name: p.name,
        type: p.type,
        currentBalance: p.currentBalance,
        phone: p.phone,
        gstin: p.gstin
      })),
      totalTransactions: transactions.length,
      recentTransactions: transactions.slice(0, 15).map(t => ({
        date: t.date,
        type: t.type,
        party: t.partyName,
        amount: t.grandTotal,
        status: t.status
      })),
      inventory: items.map(i => ({
        name: i.name,
        stock: i.currentStock,
        price: i.salePrice,
        lowStockAlertLimit: i.lowStockAlertLimit
      })),
      businessName: profile?.name || 'our store'
    };

    // 1. FAST-PATH: If query can be computed instantly locally
    const instantLocalReply = processLocalQuery(userMessage, context);
    if (instantLocalReply) {
      setTimeout(() => {
        setMessages(prev => [...prev, { role: 'model', parts: [{ text: instantLocalReply }] }]);
        setIsLoading(false);
      }, 120);
      return;
    }

    // 2. REMOTE API / INTENT PIPELINE
    try {
      const history = newMessages.slice(1, -1).slice(-4).map(({ role, parts }) => ({
        role, parts: [{ text: parts[0].text.slice(0, 6_000) }],
      }));
      const data = await postWorkspaceAI('/api/chat', user, businessId, {
        message: userMessage,
        context: {
          ...context,
          parties: context.parties?.slice(0, 150).map(({ name, type, currentBalance }) => ({ name, type, currentBalance })),
          inventory: context.inventory?.slice(0, 150),
        },
        history,
      });
      const reply =
        stripModelThinking(data.reply) ||
        processLocalQuery(userMessage, context) ||
        "I analyzed your records. Let me know if you want to check specific customer balances, sales, or inventory.";

      setMessages(prev => [...prev, { role: 'model', parts: [{ text: reply }] }]);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'The workspace AI request failed.';
      // Seamless fallback so the user NEVER gets an error or empty state
      const fallbackReply =
        processLocalQuery(userMessage, context) ||
        `${reason}

You currently have **${parties.length} parties** and **${items.length} catalogue items** recorded in UdyamMitra.

Try asking:
- *"Who owes me money?"* for outstanding customer dues
- *"Which items are low in stock?"* for inventory alerts
- *"Draft reminder for [Customer Name]"* to generate a WhatsApp message`;

      setMessages(prev => [...prev, { role: 'model', parts: [{ text: fallbackReply }] }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeSend(input);
  };

  return (
    <>
      {/* Floating Action Button */}
      <button
        onClick={() => {
          if (!isOpen && access?.scope && !transactionsReady) void fetchTransactions();
          setIsOpen(!isOpen);
        }}
        className={`fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-[9999] p-3.5 sm:p-4 rounded-full shadow-lg transition-all duration-300 ${
          isOpen
            ? 'bg-zinc-900 text-white rotate-90 scale-0 opacity-0'
            : 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400 hover:shadow-xl active:scale-95 rotate-0 scale-100 opacity-100'
        }`}
        title="Open AI Business Assistant"
      >
        <Sparkles className="w-5 h-5 sm:w-6 sm:h-6" />
      </button>

      {/* Chat Window */}
      <div
        className={`fixed bottom-20 left-3 right-3 sm:bottom-24 sm:right-6 sm:left-auto lg:bottom-6 z-[9999] w-auto sm:w-[420px] h-[75vh] sm:h-[580px] bg-[#0c0d0e] border border-zinc-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden transition-all duration-300 origin-bottom-right ${
          isOpen ? 'scale-100 opacity-100' : 'scale-75 opacity-0 pointer-events-none'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 bg-zinc-900/90 border-b border-zinc-800/80">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-heading font-semibold text-white text-sm leading-tight">
                UdyamMitra AI Assistant
              </h3>
              <p className="text-[10px] text-emerald-400 font-mono uppercase tracking-wider flex items-center gap-1.5 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Live Business Intelligence
              </p>
            </div>
          </div>
          <button
            onClick={() => setIsOpen(false)}
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-zinc-950/90">
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-emerald-500 text-zinc-950 font-medium rounded-tr-sm shadow-sm'
                    : 'bg-zinc-900/90 text-zinc-200 border border-zinc-800/80 rounded-tl-sm'
                }`}
                style={{ wordBreak: 'break-word' }}
              >
                {msg.role === 'user' ? (
                  <div style={{ whiteSpace: 'pre-wrap' }}>{msg.parts[0].text}</div>
                ) : (
                  <MarkdownRenderer text={msg.parts[0].text} />
                )}
              </div>

              {/* Copy message button for AI replies */}
              {msg.role === 'model' && idx > 0 && (
                <button
                  onClick={() => handleCopy(msg.parts[0].text, idx)}
                  className="mt-1 flex items-center gap-1 text-[10px] text-zinc-500 hover:text-zinc-300 font-medium px-2 py-0.5 rounded transition-colors"
                  title="Copy response"
                >
                  {copiedIdx === idx ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span className="text-emerald-400">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              )}
            </div>
          ))}

          {isLoading && (
            <div className="flex justify-start">
              <div className="bg-zinc-900/90 border border-zinc-800 rounded-2xl rounded-tl-sm px-4 py-3 flex items-center gap-2.5">
                <Loader2 className="w-4 h-4 text-emerald-400 animate-spin" />
                <span className="text-xs text-zinc-400 font-medium tracking-wide">
                  Analyzing business records...
                </span>
              </div>
            </div>
          )}
          <div ref={endOfMessagesRef} />
        </div>

        {/* Quick Suggestion Chips */}
        <div className="px-3 py-2 bg-zinc-900/50 border-t border-zinc-800/60 overflow-x-auto flex items-center gap-1.5 scrollbar-none">
          {QUICK_SUGGESTIONS.map((item, i) => (
            <button
              key={i}
              onClick={() => executeSend(item.query)}
              disabled={isLoading}
              className="text-[11px] whitespace-nowrap bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-800 rounded-full px-2.5 py-1 transition-all active:scale-95 disabled:opacity-50"
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Input Form */}
        <div className="p-3 bg-zinc-900/90 border-t border-zinc-800/80">
          <form onSubmit={handleFormSubmit} className="relative flex items-center">
            <input
              maxLength={4_000}
              type="text"
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="Ask about dues, sales, stock, or GST..."
              className="w-full bg-zinc-950 text-white text-xs sm:text-sm border border-zinc-800 rounded-full pl-4 pr-12 py-2.5 focus:outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/20 placeholder:text-zinc-500 font-medium transition-all"
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="absolute right-1.5 p-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 rounded-full transition-all active:scale-95 disabled:opacity-40 disabled:hover:bg-emerald-500"
              title="Send message"
            >
              <Send className="w-3.5 h-3.5 ml-0.5" />
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
