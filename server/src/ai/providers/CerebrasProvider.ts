import { OpenAICompatibleProvider } from './OpenAICompatibleProvider';
import { env } from '../../config/env';

export class CerebrasProvider extends OpenAICompatibleProvider {
  constructor() {
    super({
      providerName: 'Cerebras',
      baseUrl: env.CEREBRAS_BASE_URL,
      apiKeys: env.CEREBRAS_API_KEYS,
      models: [
        { model: 'gpt-oss-120b', maxRetry: 2 },
        { model: 'zai-glm-4.7', maxRetry: 1 },
        { model: 'gemma-4-31b', maxRetry: 1 },
      ],
      requestTimeoutMs: 60_000,
    });
  }
}
