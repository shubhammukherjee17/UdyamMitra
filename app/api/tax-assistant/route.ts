import { NextResponse } from 'next/server';

import { getAIApiKey } from '@/lib/ai/config';
import { nvidiaChatPayload } from '@/lib/ai/reply';
import { z } from 'zod';
import { aiBusinessId, aiMessage, AiRequestError, requireAiRequest } from '@/lib/ai/workspaceRequest';
import { requestNvidia } from '@/lib/ai/nvidia';

const input = z.object({
  businessId: aiBusinessId,
  message: aiMessage,
}).strict();

const SYSTEM_PROMPT = `You are UdyamMitra's educational GST assistant for Indian business owners.
Explain concepts in the language of the question. You only see this question. You have no ledger or filing access.
Never calculate a tax liability or eligible credit, guess rates, provide filing deadlines, or claim to have read records.
Direct the user to the GST workspace to review documents and the official portal or a qualified adviser for filing decisions.
Keep replies concise and omit internal reasoning.`;

export async function POST(req: Request) {
  try {
    const { message } = await requireAiRequest(req, 'tax', input);

    const apiKey = getAIApiKey();
    if (!apiKey) {
      return NextResponse.json({ reply: "⚠️ Tax Assistant is currently offline. Please try again later." });
    }


    const payload = nvidiaChatPayload([
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: message },
    ]);

    return NextResponse.json({ reply: await requestNvidia(apiKey, payload) });
  } catch (error) {
    if (error instanceof AiRequestError) return error.toResponse();
    console.error("Tax Assistant API Error.");
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
