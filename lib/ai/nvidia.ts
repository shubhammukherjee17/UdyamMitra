import { z } from 'zod';
import { AiRequestError } from '@/lib/ai/workspaceRequest';
import { NVIDIA_CHAT_MODEL, stripModelThinking } from '@/lib/ai/reply';

const completion = z.object({
  choices: z.array(z.object({
    finish_reason: z.string().nullish(),
    message: z.object({ content: z.string().max(60_000) }),
  })).min(1),
});

export async function requestNvidia(apiKey: string, payload: object, timeoutMs = 15_000) {
  // Keep both attempts inside the caller's deadline. Image requests use their own OCR fallback.
  if (!('model' in payload) || payload.model !== NVIDIA_CHAT_MODEL || timeoutMs < 6000) {
    return complete(apiKey, payload, timeoutMs);
  }
  const deadline = performance.now() + timeoutMs;
  try {
    return await complete(apiKey, payload, Math.floor(timeoutMs * 0.6));
  } catch (error) {
    const remaining = Math.floor(deadline - performance.now());
    if (!(error instanceof AiRequestError) || error.status !== 504 || remaining < 1000) throw error;
    return complete(apiKey, { ...payload, model: 'nvidia/nemotron-3.5-lightning-30b-a3b' }, remaining);
  }
}

async function complete(apiKey: string, payload: object, timeoutMs: number) {
  const signal = AbortSignal.timeout(timeoutMs);
  let data: unknown;
  try {
    const response = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ ...payload, stream: false, chat_template_kwargs: { enable_thinking: false } }),
      signal,
    });
    if (!response.ok) throw new AiRequestError(502, 'The AI provider is unavailable. Try again shortly.');
    data = await response.json();
  } catch (error) {
    if (error instanceof AiRequestError) throw error;
    if (signal.aborted || (error instanceof Error && error.name === 'TimeoutError')) {
      throw new AiRequestError(504, 'The AI provider timed out. Try again shortly.');
    }
    throw new AiRequestError(502, 'The AI provider returned an unreadable response or could not be reached.');
  }

  const parsed = completion.safeParse(data);
  const choice = parsed.success ? parsed.data.choices[0] : undefined;
  const text = choice ? stripModelThinking(choice.message.content) : '';
  if (!text || choice?.finish_reason && choice.finish_reason !== 'stop') {
    throw new AiRequestError(502, 'The AI provider returned an incomplete response.');
  }
  return text;
}

export async function requestNvidiaJson<T extends z.ZodType>(
  apiKey: string, payload: object, schema: T, timeoutMs?: number,
): Promise<z.output<T>> {
  const responseSchema = z.toJSONSchema(schema, { io: 'input', target: 'draft-07' });
  delete responseSchema.$schema;
  const text = await requestNvidia(apiKey, {
    ...payload,
    response_format: { type: 'json_schema', json_schema: { name: 'udyammitra_result', schema: responseSchema } },
  }, timeoutMs);
  const wrapped = /^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i.exec(text);
  let data: unknown;
  try {
    data = JSON.parse(wrapped?.[1] ?? text);
  } catch {
    throw new AiRequestError(502, 'The AI provider returned invalid JSON. Try again.');
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new AiRequestError(502, 'The AI provider returned invalid or incomplete details. Try again.');
  return parsed.data;
}
