import { AIResponse, Message, ChatOptions } from './providers/BaseProvider';
import { OpenAICompatibleProvider } from './providers/OpenAICompatibleProvider';
import { HuggingFaceProvider } from './providers/HuggingFaceProvider';
import { CerebrasProvider } from './providers/CerebrasProvider';
import { SambaNovaProvider } from './providers/SambaNovaProvider';
import { GeminiProvider } from './providers/GeminiProvider';
import { GrokProvider } from './providers/GrokProvider';
import { OpenRouterProvider } from './providers/OpenRouterProvider';
import { logger } from '../utils/logger';

export class ProviderChain {
  private readonly providers: OpenAICompatibleProvider[];

  constructor() {
    this.providers = this.buildProviders();
    this.logStartupStatus();
    setImmediate(() => this.validateAllKeys());
  }

  private buildProviders(): OpenAICompatibleProvider[] {
    return [
      new GrokProvider(),
      new CerebrasProvider(),
      new SambaNovaProvider(),
      new OpenRouterProvider(),
      new GeminiProvider(),
      new HuggingFaceProvider(),
    ];
  }

  private logStartupStatus(): void {
    logger.info('');
    logger.info('=== Provider Status ===');
    for (const p of this.providers) {
      const total = p.cfg.apiKeys.length;
      logger.info(`  ${p.name}: ${total} key${total !== 1 ? 's' : ''} configured`);
    }
    logger.info('');
  }

  private async validateAllKeys(): Promise<void> {
    logger.info('Validating API keys...');
    let hasIssues = false;

    for (const p of this.providers) {
      let validCount = 0;
      for (let i = 0; i < p.cfg.apiKeys.length; i++) {
        const ok = await p.validateKey(i);
        if (ok) {
          validCount++;
        } else {
          hasIssues = true;
          logger.warn(`  ${p.name}: key ${p.maskKey(p.cfg.apiKeys[i])} invalid`);
        }
      }
      logger.info(`  ${p.name}: ${validCount}/${p.cfg.apiKeys.length} valid keys`);
    }

    if (hasIssues) {
      logger.warn('Some API keys are invalid — affected providers will be skipped at runtime');
    } else {
      logger.info('All API keys validated successfully');
    }
    logger.info('');
  }

  async chat(messages: Message[], options?: ChatOptions): Promise<AIResponse> {
    const candidates = this.providers.filter((p) => p.isAvailable());

    if (candidates.length === 0) {
      this.logStats();
      throw new Error('No AI providers available. All may be on cooldown or missing valid API keys.');
    }

    const errors: string[] = [];

    for (const provider of candidates) {
      try {
        return await provider.chat(messages, options);
      } catch (err: unknown) {
        const msg = (err as Error).message;
        errors.push(msg);
        logger.warn(`[ProviderChain] ${provider.name} failed, trying next: ${msg}`);
      }
    }

    this.logStats();
    throw new Error(`All providers failed:\n${errors.join('\n')}`);
  }

  getStats() {
    return this.providers.map((p) => p.getStats());
  }

  private logStats(): void {
    logger.warn('=== Provider Health ===');
    for (const p of this.providers) {
      const s = p.getStats();
      logger.warn(
        `  ${s.provider}: available=${s.available} successRate=${s.successRate}% ` +
        `avgLatency=${s.avgLatencyMs}ms failures=${s.failureCount} ` +
        `cooldownRemaining=${Math.round(s.cooldownRemainingMs / 1000)}s`
      );
    }
  }
}

export const providerChain = new ProviderChain();
