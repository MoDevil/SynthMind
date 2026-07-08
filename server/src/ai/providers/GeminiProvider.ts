import { OpenAICompatibleProvider } from './OpenAICompatibleProvider';
import { env } from '../../config/env';

// Gemini via OpenAI-compatible endpoint
// Model names must match what Gemini's OpenAI endpoint accepts (no preview suffixes)
export class GeminiProvider extends OpenAICompatibleProvider {
  constructor() {
    super({
      providerName: 'Gemini',
      baseUrl: env.GEMINI_BASE_URL,
      apiKey: env.GEMINI_API_KEY,
      models: [
        { model: 'gemini-2.5-flash', maxRetry: 2 },
        { model: 'gemini-2.0-flash', maxRetry: 1 },
        { model: 'gemini-1.5-flash', maxRetry: 1 },
      ],
      requestTimeoutMs: 90_000,
    });
  }
}
