/**
 * Nemotron 3.5 Lightning often writes an internal reasoning trace into `content`
 * (especially when thinking is enabled and max_tokens is small). Never show that to users.
 */
export function stripModelThinking(raw: string | undefined | null): string {
  if (!raw) return '';

  let text = raw
    .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '')
    .replace(/<\|think\|>[\s\S]*?<\|\/think\|>/gi, '')
    .replace(/<reasoning\b[^>]*>[\s\S]*?<\/reasoning>/gi, '')
    .replace(/<think\b[^>]*>[\s\S]*$/i, '');

  const answerSplit = text.split(
    /\n(?:final answer|answer to the user|response to (?:the )?user|assistant response|user-facing (?:reply|response))\s*:\s*/i
  );
  if (answerSplit.length > 1) {
    text = answerSplit[answerSplit.length - 1];
  }

  text = text.trim();

  const isThinkingDump =
    /^(here'?s (my |a )?thinking process|thinking process|internal (reasoning|analysis)|analyze user input)\b/i.test(
      text
    ) || /^\s*1\.\s+(analyze|identify|the user (said|is greeting))/i.test(text);

  if (isThinkingDump) {
    return '';
  }

  return text.trim();
}

export const NVIDIA_CHAT_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';

export function nvidiaChatPayload(messages: { role: string; content: string }[]) {
  return {
    model: NVIDIA_CHAT_MODEL,
    messages,
    max_tokens: 1024,
    temperature: 0.3,
    top_p: 0.95,
    stream: false,
    // Disable the default reasoning trace so greetings don't dump a "thinking process".
    chat_template_kwargs: { enable_thinking: false },
  };
}
