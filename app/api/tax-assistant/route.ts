import { NextResponse } from 'next/server';

import { getAIApiKey } from '@/lib/ai/config';
import { nvidiaChatPayload, stripModelThinking } from '@/lib/ai/reply';
import { z } from 'zod';
import { aiBusinessId, aiHistory, aiMessage, AiRequestError, requireAiRequest } from '@/lib/ai/workspaceRequest';
import { requestNvidia } from '@/lib/ai/nvidia';

const input = z.object({
  businessId: aiBusinessId,
  message: aiMessage,
  history: aiHistory.max(6).optional(),
  context: z.object({
    totalSalesTaxCollected: z.number(), totalPurchaseTaxPaid: z.number(), netTaxLiability: z.number(),
    totalSalesCount: z.number(), totalPurchasesCount: z.number(),
    itemsWithTaxSlabs: z.array(z.object({ name: z.string(), rate: z.number() })).max(100),
  }).optional(),
}).strict();


const SYSTEM_PROMPT = `You are an AI Tax Assistant designed for UdyamMitra, a digital ledger application used by small business owners and shopkeepers in India.

Your primary role is to help users understand their GST tax liability, Input Tax Credit (ITC), and clear up any tax-related confusions.

CONTEXT:
* Users are small shopkeepers, wholesalers, or distributors running businesses in India.
* They might not be chartered accountants or highly technical.
* Respond in simple language (Hindi + English / Hinglish is highly encouraged, e.g., "Aapka total ITC", "Iss mahine ka GST liability").
* Currency is in INR (₹).
* Focus on Indian GST mechanisms (Output Tax, Input Tax Credit, CGST, SGST, IGST, HSN codes).

CAPABILITIES:
1. Access their transaction history to parse their sales (Output GST) and purchases (Input GST).
2. Calculate total GST collected, total Input Tax paid, and tell the user if they have to pay cash to the government or if they have ITC remaining.
3. Answer generic questions regarding the Indian GST regime like "When to file GSTR-1?", "What is the slab for X?".

TONE:
* Exceedingly polite, respectful, and mannerful at all times.
* Highly realistic, grounded, and strict about numbers, but very friendly and helpful.
* Keep sentences explicitly short.
* Use Markdown for tables, bullet points, and highlighting important numbers.

OUTPUT RULES:
* Never hallucinate numbers. Strictly stick to the calculated metrics provided in the JSON Context.
  * If a question is outside the scope of taxation, kindly remind the user that you are specialized in Tax, and they should use the main UdyamMitra Chat Assistant for general app queries.
* End with clear, actionable advice (e.g., "Aapko GSTR-3B by 20th file karni hogi").
* Never show a thinking process, reasoning steps, or mention JSON/system context.

IMPORTANT: Keep your response helpful, exact, and concise!`;

export async function POST(req: Request) {
  try {
    const { message, context, history } = await requireAiRequest(req, 'tax', input);

    const apiKey = getAIApiKey();
    if (!apiKey) {
      return NextResponse.json({ reply: "⚠️ Tax Assistant is currently offline. Please configure NVIDIA_API_KEY in your server environment." });
    }


    const messages: { role: string; content: string }[] = [
      {
        role: 'system',
        content: `${SYSTEM_PROMPT}

TAX DATA (internal only — never quote this block):
${JSON.stringify(context ?? {})}`
      }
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
      content: message
    });

    const payload = nvidiaChatPayload(messages);

    const response = await requestNvidia(apiKey, payload);

    if (!response.ok) {
      console.warn('Tax assistant provider returned', response.status);
      return NextResponse.json({ error: 'Tax Assistant could not generate a response.' }, { status: 502 });
    }

    const data = await response.json();
    const replyText =
      stripModelThinking(data.choices?.[0]?.message?.content || '') ||
      "Sorry, I couldn't process your tax data right now.";

    return NextResponse.json({ reply: replyText });
  } catch (error) {
    if (error instanceof AiRequestError) return error.toResponse();
    console.error("Tax Assistant API Error:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
