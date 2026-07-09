import axios from 'axios';
import { env } from '../config/env';
import { logger } from '../utils/logger';

const GEMINI_EMBED_URL = 'https://generativelanguage.googleapis.com/v1/models/gemini-embedding-001:embedContent';

let embedKeyIndex = 0;

function getEmbedKey(): string {
  const keys = env.GEMINI_API_KEYS;
  if (keys.length === 0) return '';
  const key = keys[embedKeyIndex % keys.length];
  embedKeyIndex++;
  return key;
}

export async function embedText(text: string): Promise<number[]> {
  const cleanText = text.trim().slice(0, 2048);
  const apiKey = getEmbedKey();
  const response = await axios.post(
    `${GEMINI_EMBED_URL}?key=${apiKey}`,
    {
      model: 'models/gemini-embedding-001',
      content: { parts: [{ text: cleanText }] },
    },
    { timeout: 30_000 }
  );
  return response.data.embedding.values as number[];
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
  chunks: Array<{ text: string; embedding: number[]; pageNumber?: number }>,
  k = env.RAG_TOP_K
): Promise<Array<{ text: string; score: number; index: number; pageNumber?: number }>> {
  if (chunks.length === 0) return [];

  const queryEmbedding = await embedText(query);
  const scored = chunks.map((chunk, index) => ({
    text: chunk.text,
    score: cosineSimilarity(queryEmbedding, chunk.embedding),
    index,
    pageNumber: chunk.pageNumber,
  }));

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

/** Approximate token count (1 token ≈ 4 chars for English) */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export interface PageInfo {
  pageNumber: number;
}

/**
 * Split text into overlapping chunks by token budget.
 * Respects paragraph/sentence boundaries.
 * Detects page boundaries via form-feed characters.
 */
export function chunkText(
  text: string,
  maxTokens = env.CHUNK_TOKENS,
  overlapTokens = env.CHUNK_OVERLAP_TOKENS
): string[] {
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

    if (currentTokens + paraTokens <= maxTokens) {
      current += (current ? '\n\n' : '') + para;
      currentTokens += paraTokens;
      continue;
    }

    if (paraTokens > maxTokens) {
      if (current) { pushChunk(); }
      const sentences = para.match(/[^.!?]+[.!?]+/g) ?? [para];
      current = '';
      currentTokens = 0;
      for (const sent of sentences) {
        const st = estimateTokens(sent);
        if (currentTokens + st > maxTokens && current) {
          pushChunk();
          const words = current.split(' ');
          const overlapWordCount = Math.ceil(overlapTokens / (currentTokens / Math.max(words.length, 1)));
          current = words.slice(-overlapWordCount).join(' ');
          currentTokens = estimateTokens(current);
        }
        current += (current ? ' ' : '') + sent.trim();
        currentTokens += st;
      }
      continue;
    }

    pushChunk();
    const words = current.split(' ');
    const overlapWordCount = Math.ceil(overlapTokens / (currentTokens / Math.max(words.length, 1)));
    current = words.slice(-overlapWordCount).join(' ') + '\n\n' + para;
    currentTokens = estimateTokens(current);
  }

  if (current.trim()) pushChunk();
  return chunks;
}

/**
 * Split text into chunks with page number tracking.
 * Pages are detected by form-feed characters (\x0C, \f) in the text.
 * Each chunk includes its source page range.
 */
export function chunkTextWithPages(
  text: string,
  maxTokens = env.CHUNK_TOKENS,
  overlapTokens = env.CHUNK_OVERLAP_TOKENS
): Array<{ text: string; pageNumber: number | null }> {
  // Detect page boundaries via form feeds
  const hasFormFeeds = text.includes('\x0C') || text.includes('\f');
  const pageTexts: Array<{ text: string; page: number }> = [];

  if (hasFormFeeds) {
    const separator = text.includes('\x0C') ? '\x0C' : '\f';
    const pages = text.split(separator).filter(Boolean);
    pages.forEach((pageText, i) => {
      const cleaned = pageText.trim();
      if (cleaned) pageTexts.push({ text: cleaned, page: i + 1 });
    });
  } else {
    pageTexts.push({ text, page: 1 });
  }

  const result: Array<{ text: string; pageNumber: number | null }> = [];
  let currentPage: number | null = null;
  let globalChunkIndex = 0;

  for (const { text: pageContent, page } of pageTexts) {
    const pageChunks = chunkText(pageContent, maxTokens, overlapTokens);
    for (const chunk of pageChunks) {
      if (globalChunkIndex === 0) {
        result.push({ text: chunk, pageNumber: page });
        currentPage = page;
      } else {
        result.push({ text: chunk, pageNumber: page });
      }
      globalChunkIndex++;
    }
  }

  return result;
}

logger.debug(`[Embeddings] Model=${env.EMBEDDING_MODEL} dim=${env.EMBEDDING_DIM} topK=${env.RAG_TOP_K}`);
