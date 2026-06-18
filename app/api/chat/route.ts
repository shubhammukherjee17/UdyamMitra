import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

import { CHAT_ASSISTANT_PROMPT } from '@/lib/ai/prompts';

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

    const apiKey = process.env.NVIDIA_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'NVIDIA API Key missing' }, { status: 500 });
    }

    // Build the contents array for Gemini
    // We add the system prompt and the dynamic application context as the first user message context
    const masterContextText = `
    CURRENT APPLICATION STATE (JSON):
    ${JSON.stringify(context, null, 2)}
    
    Use the above data to answer the user's questions accurately.
    `;

    const messages = [
      { role: 'system', content: CHAT_ASSISTANT_PROMPT }
    ];
    
    // Map Gemini-style history from frontend to OpenAI/NVIDIA style
    if (history && history.length > 0) {
      history.forEach((msg: ChatMessage) => {
        messages.push({
          role: msg.role === 'model' ? 'assistant' : 'user',
          content: msg.parts?.[0]?.text || ''
        });
      });
    }
    
    // Inject Context silently into the final prompt
    messages.push({
      role: 'user',
      content: masterContextText + "\n\nUser Question: " + message
    });

    const payload = {
      model: "minimaxai/minimax-m2.7",
      messages: messages,
      max_tokens: 1024,
      temperature: 0.1,
      top_p: 0.95,
      stream: false
    };
    
    // Use the model explicitly requested by the user
    payload.model = "minimaxai/minimax-m2.7";

    const response = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Gemini API Error:", errorText);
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
    const replyText = data.choices?.[0]?.message?.content || "Sorry, I couldn't understand that.";

    return NextResponse.json({ reply: replyText });
  } catch (error) {
    console.error("Chat API Error:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
