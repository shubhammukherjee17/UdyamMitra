/**
 * Cleans model output by removing internal reasoning traces, thinking tags,
 * and conversational preambles so that users receive clear, polished answers.
 */
export function stripModelThinking(raw: string | undefined | null): string {
  if (!raw) return '';

  let text = raw
    .replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, '')
    .replace(/<\|think\|>[\s\S]*?<\|\/think\|>/gi, '')
    .replace(/<reasoning\b[^>]*>[\s\S]*?<\/reasoning>/gi, '')
    .replace(/<think\b[^>]*>[\s\S]*$/i, '');

  // Split on explicit final answer markers
  const answerSplit = text.split(
    /\n(?:final answer|answer to the user|response to (?:the )?user|assistant response|user-facing (?:reply|response))\s*:\s*/i
  );
  if (answerSplit.length > 1) {
    text = answerSplit[answerSplit.length - 1];
  }

  text = text.trim();

  // If the model dumped an internal thinking process at the start
  const thinkingHeaderRegex = /^(?:here'?s (?:my |a )?thinking process|thinking process|internal (?:reasoning|analysis)|analyze user input)[\s\S]*?\n\n/i;
  if (thinkingHeaderRegex.test(text)) {
    const withoutHeader = text.replace(thinkingHeaderRegex, '').trim();
    if (withoutHeader.length > 20) {
      text = withoutHeader;
    }
  }

  // Remove numbered thinking steps like "1. Analyze User Input: ... 2. Formulate Response: ..."
  if (/^\s*1\.\s+(analyze|identify|the user)/i.test(text)) {
    // Check if there is a formulated response section
    const formulateMatch = text.match(/(?:formulate response|final response|output|direct answer)\s*:\s*["']?([\s\S]*?)["']?$/i);
    if (formulateMatch && formulateMatch[1] && formulateMatch[1].trim().length > 10) {
      return formulateMatch[1].trim();
    }
    // If it was purely truncated reasoning with no answer, return empty to trigger fallback
    return '';
  }

  return text.trim();
}

export const NVIDIA_CHAT_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';

export function nvidiaChatPayload(messages: { role: string; content: string }[]) {
  return {
    model: NVIDIA_CHAT_MODEL,
    messages,
    max_tokens: 1024,
    temperature: 0.2,
    top_p: 0.9,
    stream: false,
  };
}
