import { OpenAICompatibleProvider } from './OpenAICompatibleProvider';
import { env } from '../../config/env';

export class GrokProvider extends OpenAICompatibleProvider {
  constructor() {
    // Detect if using Groq (groq.com) or xAI (x.ai)
    const isGroq = env.GROK_BASE_URL.includes('groq.com');
    super({
      providerName: isGroq ? 'Groq' : 'Grok',
      baseUrl: env.GROK_BASE_URL,
      apiKey: env.GROK_API_KEY,
      models: isGroq
        ? [
            { model: 'llama-3.3-70b-versatile', maxRetry: 2 },
            { model: 'llama3-70b-8192',          maxRetry: 1 },
          ]
        : [
            { model: 'grok-3-mini', maxRetry: 2 },
            { model: 'grok-3',      maxRetry: 1 },
          ],
      requestTimeoutMs: 60_000,
    });
  }
}
