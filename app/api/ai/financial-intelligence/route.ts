import { NextResponse } from 'next/server';
import { FINANCIAL_INTELLIGENCE_PROMPT } from '@/lib/ai/prompts';
import { getAIApiKey } from '@/lib/ai/config';
import { NVIDIA_CHAT_MODEL } from '@/lib/ai/reply';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const { transactions, businessId } = await req.json();

    if (!businessId) {
      return NextResponse.json({ error: "Unauthorized Access" }, { status: 401 });
    }

    if (!transactions || !Array.isArray(transactions)) {
      return NextResponse.json({ error: "Missing or invalid transactions input" }, { status: 400 });
    }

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
      console.error("NVIDIA API Error in financial-intelligence:", errorText);
      return NextResponse.json({ error: 'Failed to process AI request' }, { status: response.status });
    }

    const data = await response.json();
    let replyText = data.choices?.[0]?.message?.content || "{}";
    
    // Strip markdown JSON wrapping if present
    replyText = replyText.replace(/```json\n/g, '').replace(/```\n?/g, '').trim();
    
    let parsedData = {};
    try {
      parsedData = JSON.parse(replyText);
    } catch(e) {
      console.error("Failed to parse", e);
      return NextResponse.json({ error: "Invalid JSON from AI" }, { status: 500 });
    }

    return NextResponse.json({ insights: parsedData });
  } catch (error) {
    console.error("Financial Intelligence API Error:", error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
