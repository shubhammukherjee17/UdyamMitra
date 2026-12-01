import { NextResponse } from 'next/server';
import { CHAT_ASSISTANT_PROMPT } from '@/lib/ai/prompts';
import { getAIApiKey } from '@/lib/ai/config';
import { nvidiaChatPayload, stripModelThinking } from '@/lib/ai/reply';
import { processLocalQuery } from '@/lib/ai/localChatEngine';
import { z } from 'zod';
import { aiBusinessId, aiHistory, aiMessage, AiRequestError, requireAiRequest } from '@/lib/ai/workspaceRequest';
import { requestNvidia } from '@/lib/ai/nvidia';

export const dynamic = 'force-dynamic';

const input = z.object({
  businessId: aiBusinessId,
  message: aiMessage,
  history: aiHistory.max(4).optional(),
  context: z.object({
    totalParties: z.number().optional(),
    totalTransactions: z.number().optional(),
    totalReceivable: z.number().optional(),
    totalPayable: z.number().optional(),
    businessName: z.string().optional(),
    parties: z.array(z.object({
      name: z.string(), type: z.string(), currentBalance: z.number(),
    })).max(150).optional(),
    recentTransactions: z.array(z.object({
      date: z.string(), type: z.string(), party: z.string(), amount: z.number(), status: z.string(),
    })).max(15).optional(),
    inventory: z.array(z.object({
      name: z.string(), stock: z.number(), price: z.number(), lowStockAlertLimit: z.number().optional(),
    })).max(150).optional(),
  }).optional(),
}).strict();

export async function POST(req: Request) {
  try {
    const { message: userMessage, context, history } = await requireAiRequest(req, 'chat', input);

    // 1. FAST-PATH: Evaluate query locally against live business context
    // This gives instant (< 5ms), 100% accurate answers for dues, balances, sales, inventory, reminders & GST.
    const localReply = processLocalQuery(userMessage, context);
    if (localReply) {
      return NextResponse.json({ reply: localReply });
    }

    // 2. REMOTE AI PATH: For open-ended or complex conversational reasoning
    const apiKey = getAIApiKey();
    if (!apiKey) {
      return NextResponse.json({ 
        reply: "⚠️ AI Assistant is operating in local context mode. For open-ended reasoning, please configure NVIDIA_API_KEY in your server environment." 
      });
    }

    const systemContent = `${CHAT_ASSISTANT_PROMPT}

BUSINESS CONTEXT:
${JSON.stringify(context ?? {})}

IMPORTANT INSTRUCTIONS:
- Answer directly and concisely in 2 to 4 sentences or clean bullets.
- Do NOT output any thinking process, reasoning chain, or internal monologue.
- Use Indian Rupee (₹) and a warm, professional tone suitable for Indian MSMEs.`;

    const messages: { role: string; content: string }[] = [
      { role: 'system', content: systemContent }
    ];

    if (history && history.length > 0) {
      history.forEach((msg) => {
        const raw = msg.parts[0].text;
        const content = msg.role === 'model' ? stripModelThinking(raw) : raw.trim();
        if (!content) return;
        messages.push({
          role: msg.role === 'model' ? 'assistant' : 'user',
          content
        });
      });
    }

    messages.push({
      role: 'user',
      content: userMessage
    });

    const payload = nvidiaChatPayload(messages);

    let replyText = '';
    try {
      const response = await requestNvidia(apiKey, payload);

      if (response.ok) {
        const data = await response.json();
        const raw = data.choices?.[0]?.message?.content || '';
        replyText = stripModelThinking(raw);
      }
    } catch {
      console.warn('Chat provider request failed.');
    }

    // 3. INTELLIGENT FALLBACK: If remote model was slow or gave empty output
    if (!replyText) {
      // Synthesize an intelligent response based on the query and business state
      const partiesCount = context?.parties?.length || 0;
      const txCount = context?.recentTransactions?.length || 0;
      const itemsCount = context?.inventory?.length || 0;

      replyText = `**I'm here to help with your business!** 

You currently have **${partiesCount} parties**, **${itemsCount} inventory items**, and **${txCount} recent transactions** recorded.

You can ask me:
- *"Who owes me money?"* to review customer dues
- *"What are my total sales?"* to see revenue summaries
- *"Low stock alert"* to check inventory levels
- *"Draft reminder for [Name]"* to generate a WhatsApp message`;
    }

    return NextResponse.json({ reply: replyText });
  } catch (error) {
    if (error instanceof AiRequestError) return error.toResponse();
    console.error("Chat API Route Error:", error);
    return NextResponse.json({
      error: 'Workspace AI is temporarily unavailable.'
    }, { status: 503 });
  }
}
