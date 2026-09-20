/**
 * Centralized API key resolver for AI features in UdyamMitra.
 * Strictly retrieves server-side environment variables to prevent secret leakage.
 */
export function getAIApiKey(): string {
  const key = 
    process.env.NVIDIA_API_KEY ||
    process.env.GEMINI_API_KEY ||
    '';
  
  return key.trim();
}

