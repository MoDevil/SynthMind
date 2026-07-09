import { OpenAICompatibleProvider } from './OpenAICompatibleProvider';
import { env } from '../../config/env';

export class SambaNovaProvider extends OpenAICompatibleProvider {
  constructor() {
    super({
      providerName: 'SambaNova',
      baseUrl: env.SAMBANOVA_BASE_URL,
      apiKeys: env.SAMBANOVA_API_KEYS,
      models: [
        { model: 'Meta-Llama-3.3-70B-Instruct', maxRetry: 2 },
        { model: 'DeepSeek-V3-0324',             maxRetry: 1 },
        { model: 'Qwen3-32B',                    maxRetry: 1 },
      ],
      requestTimeoutMs: 90_000,
    });
  }
}
