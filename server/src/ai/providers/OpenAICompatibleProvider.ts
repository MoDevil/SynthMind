import axios, { AxiosError } from 'axios';
import {
  AIProvider, AIResponse, Message, ChatOptions,
  FailureClass, ProviderHealth,
} from './BaseProvider';
import { logger } from '../../utils/logger';

// Cooldown durations per failure class (ms)
const COOLDOWNS: Record<FailureClass, number> = {
  auth:       24 * 60 * 60 * 1000,  // 24 h
  quota:       1 * 60 * 60 * 1000,  // 1 h
  not_found:                     0,  // skip model, no provider cooldown
  rate_limit:      60 * 1000,        // 60 s
  timeout:         15 * 1000,        // 15 s
  server:          30 * 1000,        // 30 s
  transient:       10 * 1000,        // 10 s
};

export function classifyError(err: AxiosError | Error): FailureClass {
  const axErr = err as AxiosError;
  if (axErr.code === 'ECONNABORTED' || axErr.code === 'ETIMEDOUT') return 'timeout';
  const status = axErr.response?.status;
  if (!status) return 'transient';
  if (status === 401 || status === 403) return 'auth';
  if (status === 402) return 'quota';
  if (status === 404) return 'not_found';
  if (status === 408) return 'timeout';
  if (status === 429) return 'rate_limit';
  if (status === 400) {
    // Treat model-not-supported 400s as not_found (skip model, not provider)
    const body = JSON.stringify(axErr.response?.data ?? '');
    if (body.includes('not_supported') || body.includes('not a chat model') || body.includes('model_not_supported')) {
      return 'not_found';
    }
  }
  if (status >= 500) return 'server';
  return 'transient';
}

function freshHealth(): ProviderHealth {
  return {
    unavailableUntil: 0,
    failureCount: 0,
    lastFailureClass: null,
    totalRequests: 0,
    totalSuccess: 0,
    totalLatencyMs: 0,
  };
}

export interface ModelConfig {
  model: string;
  maxRetry?: number;  // default 1
}

export interface OpenAICompatibleConfig {
  providerName: string;
  baseUrl: string;
  apiKey: string;
  models: ModelConfig[];           // tried in order
  defaultTemperature?: number;
  defaultMaxTokens?: number;
  requestTimeoutMs?: number;
  extraHeaders?: Record<string, string>;
}

/**
 * Shared base for any OpenAI-compatible provider.
 * Handles model-level retry, failure classification, health tracking.
 */
export abstract class OpenAICompatibleProvider implements AIProvider {
  readonly name: string;
  readonly health: ProviderHealth = freshHealth();
  protected readonly cfg: OpenAICompatibleConfig;

  constructor(cfg: OpenAICompatibleConfig) {
    this.name = cfg.providerName;
    this.cfg = cfg;
  }

  isAvailable(): boolean {
    if (!this.cfg.apiKey) return false;
    if (this.health.unavailableUntil > Date.now()) return false;
    return true;
  }

  async chat(messages: Message[], options: ChatOptions = {}): Promise<AIResponse> {
    const temperature = options.temperature ?? this.cfg.defaultTemperature ?? 0.7;
    const maxTokens = options.maxTokens ?? this.cfg.defaultMaxTokens ?? 4096;
    const timeout = this.cfg.requestTimeoutMs ?? 90_000;

    this.health.totalRequests++;

    for (const { model, maxRetry = 1 } of this.cfg.models) {
      for (let attempt = 1; attempt <= maxRetry; attempt++) {
        const t0 = Date.now();
        try {
          logger.debug(`[${this.name}] Trying model=${model} attempt=${attempt}`);
          const response = await axios.post(
            `${this.cfg.baseUrl}/chat/completions`,
            { model, messages, temperature, max_tokens: maxTokens, stream: false },
            {
              headers: {
                Authorization: `Bearer ${this.cfg.apiKey}`,
                'Content-Type': 'application/json',
                ...this.cfg.extraHeaders,
              },
              timeout,
            }
          );

          const msg = response.data?.choices?.[0]?.message;
          // Some reasoning models put output in `reasoning` when content is empty
          const content = msg?.content || msg?.reasoning || '';
          if (!content) throw new Error('Empty response');

          const latencyMs = Date.now() - t0;
          this.health.totalSuccess++;
          this.health.totalLatencyMs += latencyMs;
          logger.info(`[${this.name}] Success model=${model} latency=${latencyMs}ms`);
          return { content, providerUsed: this.name, modelUsed: model, latencyMs };

        } catch (err: unknown) {
          const latencyMs = Date.now() - t0;
          const failClass = classifyError(err as Error);
          const status = (err as AxiosError)?.response?.status;
          const msg = (err as AxiosError)?.response?.data
            ? JSON.stringify((err as AxiosError).response!.data).slice(0, 200)
            : (err as Error).message;

          logger.warn(
            `[${this.name}] model=${model} attempt=${attempt} ` +
            `status=${status ?? 'none'} class=${failClass}: ${msg}`
          );

          // Model-not-found: skip to next model immediately (no retry)
          if (failClass === 'not_found') break;

          // Auth/quota: set provider-level cooldown and abort all models
          if (failClass === 'auth' || failClass === 'quota') {
            this._setCooldown(failClass);
            throw new Error(`[${this.name}] ${failClass} error — provider cooling down`);
          }

          // Rate limit: set cooldown, abort this provider's attempt
          if (failClass === 'rate_limit') {
            this._setCooldown('rate_limit');
            throw new Error(`[${this.name}] rate_limited — cooling down`);
          }

          // Timeout/server: allow retry up to maxRetry, then move to next model
          if (attempt === maxRetry) {
            if (failClass === 'timeout' || failClass === 'server') {
              this._setCooldown(failClass);
            }
          }
          // If more retries remain for this model, loop
        }
      }
    }

    throw new Error(`[${this.name}] All models exhausted`);
  }

  private _setCooldown(failClass: FailureClass): void {
    const duration = COOLDOWNS[failClass];
    this.health.unavailableUntil = Date.now() + duration;
    this.health.failureCount++;
    this.health.lastFailureClass = failClass;
    const cooldownSec = Math.round(duration / 1000);
    logger.warn(`[${this.name}] Cooldown set: ${failClass} for ${cooldownSec}s`);
  }

  getStats() {
    const successRate = this.health.totalRequests > 0
      ? ((this.health.totalSuccess / this.health.totalRequests) * 100).toFixed(1)
      : 'n/a';
    const avgLatency = this.health.totalSuccess > 0
      ? Math.round(this.health.totalLatencyMs / this.health.totalSuccess)
      : 0;
    return {
      provider: this.name,
      available: this.isAvailable(),
      successRate: `${successRate}%`,
      avgLatencyMs: avgLatency,
      failureCount: this.health.failureCount,
      lastFailureClass: this.health.lastFailureClass,
      cooldownRemainingMs: Math.max(0, this.health.unavailableUntil - Date.now()),
    };
  }
}
