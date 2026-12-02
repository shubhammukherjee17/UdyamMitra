import { NextResponse } from 'next/server';
import { TRANSACTION_EXTRACTION_PROMPT } from '@/lib/ai/prompts';
import { getAIApiKey } from '@/lib/ai/config';
import { NVIDIA_CHAT_MODEL } from '@/lib/ai/reply';
import { z } from 'zod';
import { aiBusinessId, AiRequestError, requireAiRequest } from '@/lib/ai/workspaceRequest';
import { requestNvidiaJson } from '@/lib/ai/nvidia';
import { transactionResult } from '@/lib/ai/results';

export const dynamic = 'force-dynamic';
const input = z.object({ businessId: aiBusinessId, text: z.string().trim().min(1).max(4_000) }).strict();

export async function POST(req: Request) {
  try {
    const { text } = await requireAiRequest(req, 'extract', input);

    const apiKey = getAIApiKey();
    if (!apiKey) {
      return NextResponse.json({ error: 'AI service unconfigured. Please set NVIDIA_API_KEY on the server.' }, { status: 503 });
    }


    const payload = {
      model: NVIDIA_CHAT_MODEL,
      messages: [
        {
          role: 'system',
          content: TRANSACTION_EXTRACTION_PROMPT
        },
        {
          role: 'user',
          content: "Now process the following input:\n" + text
        }
      ],
      temperature: 0.1,
      max_tokens: 1024
    };

    return NextResponse.json({ result: await requestNvidiaJson(apiKey, payload, transactionResult) });
  } catch (error) {
    if (error instanceof AiRequestError) return error.toResponse();
    console.error("Extract Transaction API Error:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
