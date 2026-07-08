import { AIProvider, AIResponse, Message, ChatOptions } from './providers/BaseProvider';
import { OpenAICompatibleProvider } from './providers/OpenAICompatibleProvider';
import { HuggingFaceProvider } from './providers/HuggingFaceProvider';
import { CerebrasProvider } from './providers/CerebrasProvider';
import { SambaNovaProvider } from './providers/SambaNovaProvider';
import { GeminiProvider } from './providers/GeminiProvider';
import { GrokProvider } from './providers/GrokProvider';
import { OpenRouterProvider } from './providers/OpenRouterProvider';
import { logger } from '../utils/logger';

/**
 * Production ProviderChain.
 *
 * Priority order (edit buildProviders to change):
 *   1. Groq        — lowest latency
 *   2. Cerebras    — fast WSE inference
 *   3. SambaNova   — reliable Llama-3.3-70B
 *   4. OpenRouter  — broad model access
 *   5. Gemini      — free tier, rate limited
 *   6. HuggingFace — last resort (monthly quota)
 *
 * Providers with unavailableUntil > Date.now() are skipped automatically.
 * All health tracking and cooldown logic lives in OpenAICompatibleProvider.
 */
export class ProviderChain {
  private readonly providers: OpenAICompatibleProvider[];

  constructor() {
    this.providers = this.buildProviders();
    const available = this.providers
      .filter((p) => p.isAvailable())
      .map((p) => p.name);
    const unavailable = this.providers
      .filter((p) => !p.isAvailable())
      .map((p) => p.name);

    logger.info(`[ProviderChain] Available: ${available.join(', ') || 'none'}`);
    if (unavailable.length) {
      logger.warn(`[ProviderChain] Unavailable (no key): ${unavailable.join(', ')}`);
    }
  }

  /** Edit this to add/remove/reorder providers. Application logic untouched. */
  private buildProviders(): OpenAICompatibleProvider[] {
    return [
      new GrokProvider(),       // 1. Groq — lowest latency (~300ms)
      new CerebrasProvider(),   // 2. Cerebras — fast WSE inference
      new SambaNovaProvider(),  // 3. SambaNova — reliable Llama
      new OpenRouterProvider(), // 4. OpenRouter — broad model access
      new GeminiProvider(),     // 5. Gemini — free tier, rate limited
      new HuggingFaceProvider(), // 6. HuggingFace — last resort
    ];
  }

  async chat(messages: Message[], options?: ChatOptions): Promise<AIResponse> {
    const candidates = this.providers.filter((p) => p.isAvailable());

    if (candidates.length === 0) {
      // Log health of all providers to aid debugging
      this.logStats();
      throw new Error(
        'No AI providers available. All may be on cooldown or missing API keys.'
      );
    }

    const errors: string[] = [];

    for (const provider of candidates) {
      try {
        return await provider.chat(messages, options);
      } catch (err: unknown) {
        const msg = (err as Error).message;
        errors.push(msg);
        logger.warn(`[ProviderChain] Provider ${provider.name} failed, trying next. Reason: ${msg}`);
      }
    }

    this.logStats();
    throw new Error(`All providers failed:\n${errors.join('\n')}`);
  }

  /** Returns analytics snapshot for all providers */
  getStats() {
    return this.providers.map((p) => p.getStats());
  }

  private logStats(): void {
    logger.warn('[ProviderChain] === Provider Health Snapshot ===');
    for (const p of this.providers) {
      const s = p.getStats();
      logger.warn(
        `  ${s.provider}: available=${s.available} successRate=${s.successRate} ` +
        `avgLatency=${s.avgLatencyMs}ms failures=${s.failureCount} ` +
        `cooldownRemaining=${Math.round(s.cooldownRemainingMs / 1000)}s`
      );
    }
  }
}

// Singleton
export const providerChain = new ProviderChain();
