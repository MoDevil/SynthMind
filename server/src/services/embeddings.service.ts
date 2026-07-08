import axios from 'axios';
import { env } from '../config/env';
import { logger } from '../utils/logger';

const HF_EMBED_URL = `https://api-inference.huggingface.co/models/${env.EMBEDDING_MODEL}`;

/**
 * Get embedding vector for a text string using HuggingFace Inference API.
 * Returns a flat number[] of length EMBEDDING_DIM (384 for MiniLM).
 */
export async function embedText(text: string): Promise<number[]> {
  const cleanText = text.trim().slice(0, 512); // MiniLM max input
  const response = await axios.post(
    HF_EMBED_URL,
    { inputs: cleanText },
    {
      headers: { Authorization: `Bearer ${env.HUGGINGFACE_API_KEY}` },
      timeout: 30_000,
    }
  );
  // HF returns nested array for batch or flat array for single — normalize
  const data = response.data;
  if (Array.isArray(data[0])) return data[0] as number[];
  return data as number[];
}

/**
 * Batch embed with concurrency limit to avoid hammering the API.
 */
export async function embedBatch(
  texts: string[],
  concurrency = 3
): Promise<number[][]> {
  const results: number[][] = new Array(texts.length);
  for (let i = 0; i < texts.length; i += concurrency) {
    const slice = texts.slice(i, i + concurrency);
    const embeddings = await Promise.all(slice.map(embedText));
    for (let j = 0; j < embeddings.length; j++) {
      results[i + j] = embeddings[j];
    }
  }
  return results;
}

/** Cosine similarity between two vectors */
export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, magA = 0, magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot  += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

/**
 * Retrieve top-k most similar chunks given a query.
 * chunks: array of { text, embedding }
 */
export async function retrieveTopK(
  query: string,
  chunks: Array<{ text: string; embedding: number[] }>,
  k = env.RAG_TOP_K
): Promise<Array<{ text: string; score: number; index: number }>> {
  if (chunks.length === 0) return [];

  const queryEmbedding = await embedText(query);
  const scored = chunks.map((chunk, index) => ({
    text: chunk.text,
    score: cosineSimilarity(queryEmbedding, chunk.embedding),
    index,
  }));

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

/** Approximate token count (1 token ≈ 4 chars for English) */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Split text into overlapping chunks by token budget.
 * Respects paragraph/sentence boundaries.
 */
export function chunkText(
  text: string,
  maxTokens = env.CHUNK_TOKENS,
  overlapTokens = env.CHUNK_OVERLAP_TOKENS
): string[] {
  // Split by paragraph first, then by sentence
  const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = '';
  let currentTokens = 0;

  const pushChunk = () => {
    const trimmed = current.trim();
    if (trimmed) chunks.push(trimmed);
  };

  for (const para of paragraphs) {
    const paraTokens = estimateTokens(para);

    // Paragraph fits in current chunk
    if (currentTokens + paraTokens <= maxTokens) {
      current += (current ? '\n\n' : '') + para;
      currentTokens += paraTokens;
      continue;
    }

    // Paragraph itself exceeds max — split by sentence
    if (paraTokens > maxTokens) {
      if (current) { pushChunk(); }
      const sentences = para.match(/[^.!?]+[.!?]+/g) ?? [para];
      current = '';
      currentTokens = 0;
      for (const sent of sentences) {
        const st = estimateTokens(sent);
        if (currentTokens + st > maxTokens && current) {
          pushChunk();
          // Overlap: keep last overlapTokens worth of text
          const words = current.split(' ');
          const overlapWords = Math.ceil(overlapTokens / (currentTokens / Math.max(words.length, 1)));
          current = words.slice(-overlapWords).join(' ');
          currentTokens = estimateTokens(current);
        }
        current += (current ? ' ' : '') + sent.trim();
        currentTokens += st;
      }
      continue;
    }

    // Current chunk full — flush with overlap
    pushChunk();
    const words = current.split(' ');
    const overlapWordCount = Math.ceil(overlapTokens / (currentTokens / Math.max(words.length, 1)));
    current = words.slice(-overlapWordCount).join(' ') + '\n\n' + para;
    currentTokens = estimateTokens(current);
  }

  if (current.trim()) pushChunk();
  return chunks;
}

logger.debug(`[Embeddings] Model=${env.EMBEDDING_MODEL} dim=${env.EMBEDDING_DIM} topK=${env.RAG_TOP_K}`);
