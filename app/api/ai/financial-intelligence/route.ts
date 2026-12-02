import { NextResponse } from 'next/server';
import { FINANCIAL_INTELLIGENCE_PROMPT } from '@/lib/ai/prompts';
import { getAIApiKey } from '@/lib/ai/config';
import { NVIDIA_CHAT_MODEL } from '@/lib/ai/reply';
import { z } from 'zod';
import { aiBusinessId, AiRequestError, requireAiRequest } from '@/lib/ai/workspaceRequest';
import { requestNvidiaJson } from '@/lib/ai/nvidia';
import { insightsResult } from '@/lib/ai/results';

export const dynamic = 'force-dynamic';
const input = z.object({
  businessId: aiBusinessId,
  transactions: z.array(z.object({
    type: z.string(), amount: z.number(), partyName: z.string().optional(), date: z.string(),
    status: z.string().optional(), tags: z.array(z.string()).optional(),
    category: z.string().optional(), mood: z.string().optional(),
  })).min(1).max(50),
}).strict();

export async function POST(req: Request) {
  try {
    const { transactions } = await requireAiRequest(req, 'insights', input);

    const apiKey = getAIApiKey();
    if (!apiKey) {
      return NextResponse.json({ error: 'AI service unconfigured. Please set NVIDIA_API_KEY on the server.' }, { status: 503 });
    }


    const payload = {
      model: NVIDIA_CHAT_MODEL,
      messages: [
        { role: 'system', content: FINANCIAL_INTELLIGENCE_PROMPT },
        { role: 'user', content: "Here are the transactions:\n" + JSON.stringify(transactions) }
      ],
      max_tokens: 1024,
      temperature: 0.1,
      top_p: 0.95,
      stream: false
    };

    return NextResponse.json({ insights: await requestNvidiaJson(apiKey, payload, insightsResult) });
  } catch (error) {
    if (error instanceof AiRequestError) return error.toResponse();
    console.error("Financial Intelligence API Error:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
