import { OpenAICompatibleProvider } from './OpenAICompatibleProvider';
import { env } from '../../config/env';

// HuggingFace Inference Providers (router.huggingface.co/v1)
// Models verified as chat-compatible. User's .env PRIMARY_MODEL may differ —
// we keep it as first attempt but fall back to known working models.
export class HuggingFaceProvider extends OpenAICompatibleProvider {
  constructor() {
    // env models are user-configured; we add verified fallbacks
    const envModels = [env.PRIMARY_MODEL, env.FALLBACK_MODEL_1, env.FALLBACK_MODEL_2]
      .filter(Boolean)
      .map((m) => ({ model: m, maxRetry: 2 }));

    super({
      providerName: 'HuggingFace',
      baseUrl: env.HUGGINGFACE_BASE_URL,
      apiKey: env.HUGGINGFACE_API_KEY,
      models: [
        ...envModels,
        // Verified chat models as final fallbacks
        { model: 'mistralai/Mistral-7B-Instruct-v0.3', maxRetry: 1 },
      ],
      requestTimeoutMs: 120_000,
    });
  }
}
