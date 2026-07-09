import { OpenAICompatibleProvider } from './OpenAICompatibleProvider';
import { env } from '../../config/env';

export class HuggingFaceProvider extends OpenAICompatibleProvider {
  constructor() {
    const envModels = [env.PRIMARY_MODEL, env.FALLBACK_MODEL_1, env.FALLBACK_MODEL_2]
      .filter(Boolean)
      .map((m) => ({ model: m, maxRetry: 2 }));

    super({
      providerName: 'HuggingFace',
      baseUrl: env.HUGGINGFACE_BASE_URL,
      apiKeys: env.HUGGINGFACE_API_KEYS,
      models: [
        ...envModels,
        { model: 'mistralai/Mistral-7B-Instruct-v0.3', maxRetry: 1 },
      ],
      requestTimeoutMs: 120_000,
    });
  }
}
