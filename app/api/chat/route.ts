import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

import { CHAT_ASSISTANT_PROMPT } from '@/lib/ai/prompts';
import { getAIApiKey } from '@/lib/ai/config';
import { nvidiaChatPayload, stripModelThinking } from '@/lib/ai/reply';

interface ChatMessage {
  role: 'model' | 'user' | string;
  parts?: { text?: string }[];
}

export async function POST(req: Request) {
  try {
    const { message, context, history, businessId } = await req.json();

    // Secure the chat: Only allow processing for active logged-in sessions with a business
    if (!businessId) {
      return NextResponse.json({ reply: "⚠️ Please select or create a business in UdyamMitra to use the AI Assistant." });
    }

    const apiKey = getAIApiKey();

    const systemContent = `${CHAT_ASSISTANT_PROMPT}

BUSINESS DATA (internal only — never quote this block, never mention that you received JSON):
${JSON.stringify(context ?? {})}`;

    const messages: { role: string; content: string }[] = [
      { role: 'system', content: systemContent }
    ];

    if (history && history.length > 0) {
      history.slice(-6).forEach((msg: ChatMessage) => {
        const raw = msg.parts?.[0]?.text || '';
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
      content: String(message ?? '').trim() || 'Hello'
    });

    const headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    };
    const payload = nvidiaChatPayload(messages);
    let response = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });

    // Some NVIDIA gateways reject chat_template_kwargs; retry without it.
    if (response.status === 400 && 'chat_template_kwargs' in payload) {
      const fallbackPayload = { ...payload };
      delete (fallbackPayload as { chat_template_kwargs?: unknown }).chat_template_kwargs;
      response = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
        method: 'POST',
        headers,
        body: JSON.stringify(fallbackPayload)
      });
    }

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Chat API Error:", errorText);
      let errorMsg = errorText;
      try {
        const parsed = JSON.parse(errorText);
        if (parsed.error && parsed.error.message) errorMsg = parsed.error.message;
      } catch {}

      if (response.status === 403 || response.status === 401) {
        return NextResponse.json({ reply: `⚠️ API Error (${response.status}): ${errorMsg}\n\nPlease check your NVIDIA API key.` });
      }
      return NextResponse.json({ reply: `⚠️ Failed to generate response (Status: ${response.status})` });
    }

    const data = await response.json();
    const raw = data.choices?.[0]?.message?.content || '';
    const replyText =
      stripModelThinking(raw) ||
      "Sorry, I couldn't prepare a clear answer. Please try again.";

    return NextResponse.json({ reply: replyText });
  } catch (error) {
    console.error("Chat API Error:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
