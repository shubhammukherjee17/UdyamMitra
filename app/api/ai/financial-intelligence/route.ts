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
  consent: z.literal(true),
  totals: z.strictObject({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    documents: z.int().nonnegative(),
    purchaseDocuments: z.int().nonnegative(),
    netPurchasesINR: z.number().min(-Number.MAX_SAFE_INTEGER / 100).max(Number.MAX_SAFE_INTEGER / 100),
    netSalesINR: z.number().min(-Number.MAX_SAFE_INTEGER / 100).max(Number.MAX_SAFE_INTEGER / 100),
  }).refine(value => value.documents + value.purchaseDocuments > 0),
}).strict();

export async function POST(req: Request) {
  try {
    const { totals } = await requireAiRequest(req, 'insights', input);

    const apiKey = getAIApiKey();
    if (!apiKey) {
      return NextResponse.json({ error: 'AI service is temporarily unavailable.' }, { status: 503 });
    }


    const payload = {
      model: NVIDIA_CHAT_MODEL,
      messages: [
        { role: 'system', content: FINANCIAL_INTELLIGENCE_PROMPT },
        { role: 'user', content: JSON.stringify(totals) }
      ],
      max_tokens: 1024,
      temperature: 0.1,
      top_p: 0.95,
      stream: false
    };

    return NextResponse.json({ insights: await requestNvidiaJson(apiKey, payload, insightsResult) });
  } catch (error) {
    if (error instanceof AiRequestError) return error.toResponse();
    console.error("Financial Intelligence API Error.");
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
