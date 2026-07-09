import { OpenAICompatibleProvider } from './OpenAICompatibleProvider';
import { env } from '../../config/env';

export class OpenRouterProvider extends OpenAICompatibleProvider {
  constructor() {
    super({
      providerName: 'OpenRouter',
      baseUrl: env.OPENROUTER_BASE_URL,
      apiKeys: env.OPENROUTER_API_KEYS,
      models: [
        { model: env.OPENROUTER_MODEL,               maxRetry: 2 },
        { model: 'mistralai/mistral-7b-instruct',    maxRetry: 1 },
      ],
      requestTimeoutMs: 90_000,
      extraHeaders: {
        'HTTP-Referer': 'https://synthmind.app',
        'X-Title': 'SynthMind',
      },
    });
  }
}
