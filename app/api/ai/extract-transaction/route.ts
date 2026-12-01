import { NextResponse } from 'next/server';
import { TRANSACTION_EXTRACTION_PROMPT } from '@/lib/ai/prompts';
import { getAIApiKey } from '@/lib/ai/config';
import { NVIDIA_CHAT_MODEL } from '@/lib/ai/reply';
import { z } from 'zod';
import { aiBusinessId, AiRequestError, requireAiRequest } from '@/lib/ai/workspaceRequest';
import { requestNvidia } from '@/lib/ai/nvidia';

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

    const response = await requestNvidia(apiKey, payload);

    if (!response.ok) {
      console.warn('Transaction extraction provider returned', response.status);
      return NextResponse.json({ error: 'Failed to process AI request' }, { status: 502 });
    }

    const data = await response.json();
    let replyText = data.choices?.[0]?.message?.content || "{}";
    
    // Clean up markdown wrapping if present
    replyText = replyText.replace(/```json/g, '').replace(/```/g, '').trim();

    let parsedData = {};
    try {
      parsedData = JSON.parse(replyText);
    } catch {
      return NextResponse.json({ error: "Invalid JSON from AI" }, { status: 500 });
    }

    return NextResponse.json({ result: parsedData });
  } catch (error) {
    if (error instanceof AiRequestError) return error.toResponse();
    console.error("Extract Transaction API Error:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
