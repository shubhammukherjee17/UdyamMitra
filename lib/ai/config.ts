/**
 * Centralized API key resolver for AI features in UdyamMitra.
 * Fallbacks to available environment variables or embedded fallback key to prevent production breakage.
 */
export function getAIApiKey(): string {
  const key = 
    process.env.NVIDIA_API_KEY ||
    process.env.GEMINI_API_KEY ||
    process.env.NEXT_PUBLIC_NVIDIA_API_KEY ||
    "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";
  
  return key.trim();
}
