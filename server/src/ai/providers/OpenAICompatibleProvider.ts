import axios, { AxiosError } from 'axios';
import {
  AIProvider, AIResponse, Message, ChatOptions,
  FailureClass, ProviderHealth,
} from './BaseProvider';
import { logger } from '../../utils/logger';

const COOLDOWNS: Record<FailureClass, number> = {
  auth:       24 * 60 * 60 * 1000,
  quota:       1 * 60 * 60 * 1000,
  not_found:                     0,
  rate_limit:      60 * 1000,
  timeout:         15 * 1000,
  server:          30 * 1000,
  transient:       10 * 1000,
};

export function classifyError(err: AxiosError | Error): FailureClass {
  const axErr = err as AxiosError;
  if (axErr.code === 'ECONNABORTED' || axErr.code === 'ETIMEDOUT' || axErr.code === 'ECONNRESET') return 'timeout';
  const status = axErr.response?.status;
  if (!status) {
    if ((err as Error).message?.includes('timeout') || (err as Error).message?.includes('socket')) return 'timeout';
    return 'transient';
  }
  if (status === 401 || status === 403) return 'auth';
  if (status === 402) return 'quota';
  if (status === 404) return 'not_found';
  if (status === 408) return 'timeout';
  if (status === 429) return 'rate_limit';
  if (status === 400) {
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
  maxRetry?: number;
}

export interface OpenAICompatibleConfig {
  providerName: string;
  baseUrl: string;
  apiKeys: string[];
  models: ModelConfig[];
  defaultTemperature?: number;
  defaultMaxTokens?: number;
  requestTimeoutMs?: number;
  extraHeaders?: Record<string, string>;
}

export abstract class OpenAICompatibleProvider implements AIProvider {
  readonly name: string;
  readonly health: ProviderHealth = freshHealth();
  readonly cfg: OpenAICompatibleConfig;
  validKeys: boolean[] = [];

  constructor(cfg: OpenAICompatibleConfig) {
    this.name = cfg.providerName;
    this.cfg = cfg;
    this.validKeys = this.cfg.apiKeys.map(() => true);
  }

  get validKeyCount(): number {
    return this.validKeys.filter(Boolean).length;
  }

  isAvailable(): boolean {
    if (this.validKeyCount === 0) return false;
    if (this.health.unavailableUntil > Date.now()) return false;
    return true;
  }

  maskKey(key: string): string {
    if (key.length <= 8) return '****';
    return key.slice(0, 4) + '****' + key.slice(-4);
  }

  async validateKey(keyIndex: number): Promise<boolean> {
    const apiKey = this.cfg.apiKeys[keyIndex];
    if (!apiKey) {
      this.validKeys[keyIndex] = false;
      return false;
    }
    try {
      await axios.get(`${this.cfg.baseUrl}/models`, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          ...this.cfg.extraHeaders,
        },
        timeout: 10_000,
      });
      this.validKeys[keyIndex] = true;
      return true;
    } catch {
      this.validKeys[keyIndex] = false;
      return false;
    }
  }

  async chat(messages: Message[], options: ChatOptions = {}): Promise<AIResponse> {
    const temperature = options.temperature ?? this.cfg.defaultTemperature ?? 0.7;
    const maxTokens = options.maxTokens ?? this.cfg.defaultMaxTokens ?? 4096;
    const timeout = this.cfg.requestTimeoutMs ?? 90_000;

    this.health.totalRequests++;

    // Track which errors are persistent (across all keys)
    const keyErrors: FailureClass[] = [];

    // Outer loop: rotate through valid API keys
    for (let keyIndex = 0; keyIndex < this.cfg.apiKeys.length; keyIndex++) {
      if (!this.validKeys[keyIndex]) continue;
      const apiKey = this.cfg.apiKeys[keyIndex];

      for (const { model, maxRetry = 1 } of this.cfg.models) {
        for (let attempt = 1; attempt <= maxRetry; attempt++) {
          const t0 = Date.now();
          try {
            logger.debug(`[${this.name}] key=${keyIndex} model=${model} attempt=${attempt}`);
            const response = await axios.post(
              `${this.cfg.baseUrl}/chat/completions`,
              { model, messages, temperature, max_tokens: maxTokens, stream: false },
              {
                headers: {
                  Authorization: `Bearer ${apiKey}`,
                  'Content-Type': 'application/json',
                  ...this.cfg.extraHeaders,
                },
                timeout,
              }
            );

            const msg = response.data?.choices?.[0]?.message;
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
            const errMsg = (err as AxiosError)?.response?.data
              ? JSON.stringify((err as AxiosError).response!.data).slice(0, 200)
              : (err as Error).message;

            logger.warn(
              `[${this.name}] key=${keyIndex} model=${model} attempt=${attempt} ` +
              `status=${status ?? 'none'} class=${failClass}: ${errMsg}`
            );

            // Model-not-found: skip to next model immediately
            if (failClass === 'not_found') break;

            // Auth/quota: set provider cooldown, all keys will fail
            if (failClass === 'auth' || failClass === 'quota') {
              this.setCooldown(failClass);
              throw new Error(`[${this.name}] ${failClass} — all keys invalid`);
            }

            // Rate limit: try next key immediately (no cooldown for this key)
            if (failClass === 'rate_limit') {
              keyErrors.push('rate_limit');
              break; // break model loop, next key will try all models
            }

            // Timeout/server: retry current model, then try next model, then next key
            if (failClass === 'timeout' || failClass === 'server') {
              keyErrors.push(failClass);
              if (attempt < maxRetry) continue;
              break; // move to next model
            }

            // Transient: retry
            if (attempt < maxRetry) continue;
            break;
          }
        }
      }
    }

    // All keys exhausted — set cooldown based on most severe error
    const hasServer = keyErrors.includes('server');
    const hasTimeout = keyErrors.includes('timeout');
    const hasRateLimit = keyErrors.includes('rate_limit');

    if (hasServer) {
      this.setCooldown('server');
    } else if (hasTimeout) {
      this.setCooldown('timeout');
    } else if (hasRateLimit) {
      this.setCooldown('rate_limit');
    } else {
      this.setCooldown('transient');
    }

    throw new Error(`[${this.name}] All keys/models exhausted`);
  }

  private setCooldown(failClass: FailureClass): void {
    const duration = COOLDOWNS[failClass];
    this.health.unavailableUntil = Date.now() + duration;
    this.health.failureCount++;
    this.health.lastFailureClass = failClass;
    logger.warn(`[${this.name}] Cooldown: ${failClass} for ${Math.round(duration / 1000)}s`);
  }

  getStats() {
    const successRate = this.health.totalRequests > 0
      ? Math.round((this.health.totalSuccess / this.health.totalRequests) * 100)
      : 0;
    const avgLatency = this.health.totalSuccess > 0
      ? Math.round(this.health.totalLatencyMs / this.health.totalSuccess)
      : 0;
    return {
      provider: this.name,
      available: this.isAvailable(),
      successRate,
      avgLatencyMs: avgLatency,
      failureCount: this.health.failureCount,
      lastFailureClass: this.health.lastFailureClass,
      cooldownRemainingMs: Math.max(0, this.health.unavailableUntil - Date.now()),
    };
  }
}
