'use client';

import { useState, useRef, useEffect } from 'react';
import { useMasterDataStore } from '@/store/useMasterDataStore';
import { useTransactionStore } from '@/store/useTransactionStore';
import { Sparkles, X, Send, Loader2 } from 'lucide-react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { stripModelThinking } from '@/lib/ai/reply';

interface ChatMessage {
  role: 'user' | 'model';
  parts: [{ text: string }];
}

export function ChatAssistant() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([{
    role: 'model', 
    parts: [{ text: 'Namaste! I am your AI Assistant. How can I help you check your balances, analyze sales, or generate a payment reminder today?' }]
  }]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const endOfMessagesRef = useRef<HTMLDivElement>(null);
  
  // App Data for Context
  const { parties, items } = useMasterDataStore();
  const { transactions } = useTransactionStore();

  // Scroll to bottom when new messages arrive
  useEffect(() => {
    if (isOpen) {
      endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMessage = input.trim();
    setInput('');
    
    // Add User Message to UI instantly
    const newMessages: ChatMessage[] = [...messages, { role: 'user', parts: [{ text: userMessage }] }];
    setMessages(newMessages);
    setIsLoading(true);

    try {
      // Build a lightweight context wrapper
      const context = {
        totalParties: parties.length,
        parties: parties.map(p => ({ name: p.name, type: p.type, currentBalance: p.currentBalance })),
        totalTransactions: transactions.length,
        recentTransactions: transactions.slice(0, 10).map(t => ({ 
           date: t.date, type: t.type, party: t.partyName, amount: t.grandTotal, status: t.status 
        })),
        inventory: items.map(i => ({ name: i.name, stock: i.currentStock, price: i.salePrice }))
      };

      // Exclude the last user message (sent separately) and the canned welcome.
      const historyToSend = newMessages.slice(1, -1);

      // We explicitly pass the businessId to ensure complete data isolation per user session 
      const businessId = useMasterDataStore.getState().businessId;

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: userMessage,
          context: context,
          history: historyToSend,
          businessId
        })
      });

      if (!response.ok) throw new Error('API Error');

      const data = await response.json();
      const reply =
        stripModelThinking(data.reply) ||
        "Sorry, I couldn't prepare a clear answer. Please try again.";
      setMessages(prev => [...prev, { role: 'model', parts: [{ text: reply }] }]);

    } catch (err) {
      // In development, passing the Error object to console.error triggers the Next.js Red Overlay.
      // We log it as a string to prevent the UI from "crashing" during network dropouts (e.g. server restarts).
      console.log("Chat fetch error:", String(err));
      setMessages(prev => [...prev, { role: 'model', parts: [{ text: "Oops, network issue or API error occurred. Make sure your server is running and try again." }] }]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      {/* Floating Action Button */}
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className={`fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-[9999] p-3.5 sm:p-4 rounded-full shadow-lg transition-all duration-300 ${isOpen ? 'bg-zinc-900 text-white rotate-90 scale-0 opacity-0' : 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400 hover:shadow-xl active:scale-95 rotate-0 scale-100 opacity-100'}`}
        title="Open Assistant"
      >
        <Sparkles className="w-5 h-5 sm:w-6 sm:h-6" />
      </button>

      {/* Chat Window */}
      <div 
        className={`fixed bottom-20 left-4 right-4 sm:bottom-24 sm:right-6 sm:left-auto lg:bottom-6 z-[9999] w-auto sm:w-full max-w-none sm:max-w-[380px] h-[70vh] sm:h-[550px] bg-[#141414] border border-zinc-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden transition-all duration-300 origin-bottom-right ${isOpen ? 'scale-100 opacity-100' : 'scale-75 opacity-0 pointer-events-none'}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 bg-[#181818] border-b border-zinc-800">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-emerald-400" />
            </div>
            <div>
              <h3 className="font-semibold text-white text-sm">Financial Assistant</h3>
              <p className="text-[10px] text-emerald-400 font-semibold uppercase tracking-wider flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span> Online
              </p>
            </div>
          </div>
          <button 
            onClick={() => setIsOpen(false)}
            className="p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-zinc-950/80">
          {messages.map((msg, idx) => (
            <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div 
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${msg.role === 'user' ? 'bg-emerald-500 text-zinc-950 font-medium rounded-tr-sm shadow-sm' : 'bg-[#1e1e1e] text-zinc-200 border border-zinc-800 rounded-tl-sm'}`}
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
              <div className="bg-[#1e1e1e] border border-zinc-800 rounded-2xl rounded-tl-sm px-4 py-3 flex items-center gap-2">
                <Loader2 className="w-4 h-4 text-emerald-400 animate-spin" />
                <span className="text-xs text-zinc-400 font-medium tracking-wide">Analyzing data...</span>
              </div>
            </div>
          )}
          <div ref={endOfMessagesRef} />
        </div>

        {/* Input */}
        <div className="p-3 bg-[#181818] border-t border-zinc-800">
          <form onSubmit={handleSend} className="relative flex items-center">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about dues, insights, or bills..."
              className="w-full bg-zinc-900 text-white text-sm border border-zinc-700/80 rounded-full pl-4 pr-12 py-2.5 focus:outline-none focus:border-emerald-500/40 focus:ring-2 focus:ring-emerald-500/20 placeholder:text-zinc-500 font-medium transition-all"
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="absolute right-1.5 p-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 rounded-full transition-all active:scale-95 disabled:opacity-50 disabled:hover:bg-emerald-500"
            >
              <Send className="w-3.5 h-3.5 ml-0.5" />
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
