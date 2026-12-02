/**
 * Centralized API key resolver for AI features in UdyamMitra.
 * Strictly retrieves server-side environment variables to prevent secret leakage.
 */
export function getAIApiKey(): string {
  return process.env.NVIDIA_API_KEY?.trim() ?? '';
}

