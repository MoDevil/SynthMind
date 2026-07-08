export interface Message {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AIResponse {
  content: string;
  providerUsed: string;
  modelUsed: string;
  latencyMs: number;
}

export interface ChatOptions {
  temperature?: number;
  maxTokens?: number;
}

/** Error classification for smart failover */
export type FailureClass =
  | 'auth'        // 401/403 — credential issue
  | 'quota'       // 402 — billing quota
  | 'not_found'   // 404 — model unavailable
  | 'rate_limit'  // 429 — too many requests
  | 'timeout'     // 408 / ECONNABORTED
  | 'server'      // 5xx — provider-side failure
  | 'transient';  // unknown / network

export interface ProviderHealth {
  unavailableUntil: number;   // epoch ms; 0 = available
  failureCount: number;
  lastFailureClass: FailureClass | null;
  totalRequests: number;
  totalSuccess: number;
  totalLatencyMs: number;
}

export interface AIProvider {
  readonly name: string;
  readonly health: ProviderHealth;
  isAvailable(): boolean;
  chat(messages: Message[], options?: ChatOptions): Promise<AIResponse>;
}
