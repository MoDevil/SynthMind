import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

function required(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing required environment variable: ${key}`);
  return value;
}

function optional(key: string, defaultValue: string): string {
  return process.env[key] || defaultValue;
}

function parseKeys(raw: string): string[] {
  return raw.split(',').map((k) => k.trim()).filter(Boolean);
}

export const env = {
  NODE_ENV: optional('NODE_ENV', 'development'),
  PORT: parseInt(optional('PORT', '5000'), 10),

  MONGODB_URI: required('MONGODB_URI'),

  JWT_SECRET: required('JWT_SECRET'),
  JWT_REFRESH_SECRET: required('JWT_REFRESH_SECRET'),

  UPLOAD_DIR: optional('UPLOAD_DIR', 'uploads/pdfs'),
  MAX_UPLOAD_SIZE_MB: parseInt(optional('MAX_UPLOAD_SIZE_MB', '100'), 10),

  LOG_LEVEL: optional('LOG_LEVEL', 'info'),

  // HuggingFace — primary LLM + embeddings
  HUGGINGFACE_API_KEYS: parseKeys(optional('HUGGINGFACE_API_KEYS', optional('HUGGINGFACE_API_KEY', ''))),
  HUGGINGFACE_BASE_URL: optional('HUGGINGFACE_BASE_URL', 'https://router.huggingface.co/v1'),
  PRIMARY_MODEL: optional('PRIMARY_MODEL', 'deepseek-ai/DeepSeek-V4-Pro'),
  FALLBACK_MODEL_1: optional('FALLBACK_MODEL_1', 'Qwen/Qwen3.6-35B-A3B'),
  FALLBACK_MODEL_2: optional('FALLBACK_MODEL_2', 'zai-org/GLM-5.2'),

  // Cerebras
  CEREBRAS_API_KEYS: parseKeys(optional('CEREBRAS_API_KEYS', optional('CEREBRAS_API_KEY', ''))),
  CEREBRAS_BASE_URL: optional('CEREBRAS_BASE_URL', 'https://api.cerebras.ai/v1'),

  // SambaNova
  SAMBANOVA_API_KEYS: parseKeys(optional('SAMBANOVA_API_KEYS', optional('SAMBANOVA_API_KEY', ''))),
  SAMBANOVA_BASE_URL: optional('SAMBANOVA_BASE_URL', 'https://api.sambanova.ai/v1'),

  // Gemini
  GEMINI_API_KEYS: parseKeys(optional('GEMINI_API_KEYS', optional('GEMINI_API_KEY', ''))),
  GEMINI_BASE_URL: optional('GEMINI_BASE_URL', 'https://generativelanguage.googleapis.com/v1beta/openai'),

  // Grok
  GROK_API_KEYS: parseKeys(optional('GROK_API_KEYS', optional('GROK_API_KEY', ''))),
  GROK_BASE_URL: optional('GROK_BASE_URL', 'https://api.groq.com/openai/v1'),

  // OpenRouter
  OPENROUTER_API_KEYS: parseKeys(optional('OPENROUTER_API_KEYS', optional('OPENROUTER_API_KEY', ''))),
  OPENROUTER_BASE_URL: optional('OPENROUTER_BASE_URL', 'https://openrouter.ai/api/v1'),
  OPENROUTER_MODEL: optional('OPENROUTER_MODEL', 'deepseek/deepseek-chat'),

  // Embedding model (Gemini embedding-001)
  EMBEDDING_MODEL: optional('EMBEDDING_MODEL', 'gemini-embedding-001'),
  EMBEDDING_DIM: parseInt(optional('EMBEDDING_DIM', '3072'), 10),

  // RAG config
  CHUNK_TOKENS: parseInt(optional('CHUNK_TOKENS', '200'), 10),
  CHUNK_OVERLAP_TOKENS: parseInt(optional('CHUNK_OVERLAP_TOKENS', '20'), 10),
  RAG_TOP_K: parseInt(optional('RAG_TOP_K', '5'), 10),

  isDev(): boolean { return this.NODE_ENV === 'development'; },
  isProd(): boolean { return this.NODE_ENV === 'production'; },
};
