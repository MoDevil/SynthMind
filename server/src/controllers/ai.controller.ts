import { Response, NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import { AuthRequest } from '../middleware/auth.middleware';
import { PDF } from '../models/PDF';
import { providerChain } from '../ai/ProviderChain';
import { buildSummaryMessages, SummaryType } from '../ai/prompts/summary';
import { buildMindMapMessages, parseMindMapResponse } from '../ai/prompts/mindmap';
import { parsePodcastScript } from '../ai/prompts/podcast';
import { buildPodcastPipeline } from '../ai/prompts/podcast';
import { generateTTSSegment, checkEdgeTTSAvailable } from '../services/tts.service';
import { shouldSummarize, generateChatSummary, buildChatContext } from '../services/chatMemory.service';
import { retrieveTopK } from '../services/embeddings.service';
import { storageService } from '../services/storage/LocalStorageService';
import { createError } from '../middleware/error.middleware';
import { logger } from '../utils/logger';
import { env } from '../config/env';

async function getPDFWithText(pdfId: string, userId: string) {
  const pdf = await PDF.findOne({ _id: pdfId, userId });
  if (!pdf) throw createError('PDF not found', 404);
  if (pdf.status !== 'ready') throw createError('PDF is still processing. Please wait.', 400);
  if (!pdf.extractedText) throw createError('No text could be extracted from this PDF', 400);
  return pdf;
}

// ─── Chat ───────────────────────────────────────────────────────────────────

export async function chat(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!._id.toString();
    const { pdfId, message } = req.body;

    if (!pdfId || !message) return next(createError('pdfId and message are required', 400));

    const pdf = await getPDFWithText(pdfId, userId);

    let relevantChunks: Array<{ text: string; score: number; pageNumber?: number }> = [];
    if (pdf.embeddingsReady && pdf.chunks.length > 0) {
      const hits = await retrieveTopK(message, pdf.chunks, env.RAG_TOP_K);
      relevantChunks = hits.map((h) => ({ text: h.text, score: h.score, pageNumber: h.pageNumber }));

      // Task 2 — RAG diagnostic logging
      const chunkTokenEstimate = relevantChunks.reduce((sum, c) => sum + Math.ceil(c.text.length / 4), 0);
      const msgTokenEstimate = Math.ceil(message.length / 4);
      logger.info(
        `[RAG] ${hits.length}/${pdf.chunks.length} chunks retrieved ` +
        `| indices=[${hits.map((h) => h.index).join(',')}] ` +
        `| scores=[${hits.map((h) => h.score.toFixed(3)).join(',')}] ` +
        `| chunk_tokens≈${chunkTokenEstimate} | query_tokens≈${msgTokenEstimate} ` +
        `| total_context_tokens≈${chunkTokenEstimate + msgTokenEstimate}`
      );
    } else {
      relevantChunks = [{ text: pdf.extractedText.slice(0, 6000), score: 1, pageNumber: undefined }];
      const fallbackTokens = Math.ceil(Math.min(pdf.extractedText.length, 6000) / 4);
      logger.warn(`[RAG] Embeddings not ready — fallback text used (≈${fallbackTokens} tokens)`);
    }

    // Build context-aware messages
    const messages = buildChatContext(
      pdf.originalName,
      relevantChunks,
      pdf.chatHistory,
      pdf.chatMemory,
      message
    );

    // Task 3 — prompt token estimate for rolling summary verification
    const promptTokenEstimate = messages.reduce((sum, m) => sum + Math.ceil(m.content.length / 4), 0);
    logger.info(`[Chat] Prompt tokens≈${promptTokenEstimate} | memory=${pdf.chatMemory ? 'yes' : 'none'} | historyMsgs=${pdf.chatHistory.length}`);

    const response = await providerChain.chat(messages, { temperature: 0.3 });

    // Persist new messages
    pdf.chatHistory.push({ role: 'user', content: message, timestamp: new Date() });
    pdf.chatHistory.push({ role: 'assistant', content: response.content, timestamp: new Date() });

    // Cap history at 200 messages
    if (pdf.chatHistory.length > 200) {
      pdf.chatHistory = pdf.chatHistory.slice(-200);
    }

    // Roll summary if threshold reached
    if (shouldSummarize(pdf.chatHistory, pdf.chatMemory)) {
      generateChatSummary(pdf.originalName, pdf.chatHistory, pdf.chatMemory)
        .then(async (mem) => {
          await PDF.findByIdAndUpdate(pdfId, { chatMemory: mem });
          logger.info(`[ChatMemory] Summary updated for ${pdfId}`);
        })
        .catch((e) => logger.warn(`[ChatMemory] Summary failed: ${e.message}`));
    }

    await pdf.save();

    res.json({
      success: true,
      data: {
        reply: response.content,
        providerUsed: response.providerUsed,
        modelUsed: response.modelUsed,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getChatHistory(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!._id.toString();
    const { pdfId } = req.params;
    const pdf = await PDF.findOne({ _id: pdfId, userId }).select('chatHistory');
    if (!pdf) return next(createError('PDF not found', 404));
    res.json({ success: true, data: { history: pdf.chatHistory } });
  } catch (error) { next(error); }
}

export async function clearChatHistory(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!._id.toString();
    const { pdfId } = req.params;
    await PDF.findOneAndUpdate({ _id: pdfId, userId }, { chatHistory: [], chatMemory: undefined });
    res.json({ success: true, message: 'Chat history cleared' });
  } catch (error) { next(error); }
}

// ─── Summary ────────────────────────────────────────────────────────────────

export async function summarize(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!._id.toString();
    const { pdfId, type = 'detailed' } = req.body;

    if (!pdfId) return next(createError('pdfId is required', 400));
    if (!['short', 'detailed', 'bullet'].includes(type)) {
      return next(createError('type must be short, detailed, or bullet', 400));
    }

    const pdf = await getPDFWithText(pdfId, userId);

    // Cache check
    const cacheKey = `cachedSummary${type.charAt(0).toUpperCase() + type.slice(1)}` as
      'cachedSummaryShort' | 'cachedSummaryDetailed' | 'cachedSummaryBullet';
    if (pdf[cacheKey]) {
      logger.debug(`[Summary] Cache hit for ${pdfId} type=${type}`);
      return void res.json({
        success: true,
        data: { summary: pdf[cacheKey], type, cached: true },
      });
    }

    const messages = buildSummaryMessages(pdf.extractedText, type as SummaryType);
    const maxOutputTokens = type === 'detailed' ? 4096 : type === 'bullet' ? 2048 : 1024;
    const response = await providerChain.chat(messages, { temperature: 0.3, maxTokens: maxOutputTokens });

    // Store in cache
    await PDF.findByIdAndUpdate(pdfId, { [cacheKey]: response.content });

    res.json({
      success: true,
      data: { summary: response.content, type, providerUsed: response.providerUsed },
    });
  } catch (error) { next(error); }
}

// ─── Mind Map ───────────────────────────────────────────────────────────────

export async function generateMindMap(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!._id.toString();
    const { pdfId } = req.body;
    if (!pdfId) return next(createError('pdfId is required', 400));

    const pdf = await getPDFWithText(pdfId, userId);

    // Cache check
    if (pdf.cachedMindMap) {
      logger.debug(`[MindMap] Cache hit for ${pdfId}`);
      return void res.json({
        success: true,
        data: { mindMap: JSON.parse(pdf.cachedMindMap), cached: true },
      });
    }

    const messages = buildMindMapMessages(pdf.extractedText);
    const response = await providerChain.chat(messages, { temperature: 0.2, maxTokens: 3000 });

    let mindMap;
    try {
      mindMap = parseMindMapResponse(response.content);
    } catch (parseError: any) {
      logger.error(`[MindMap] Parse error: ${parseError.message}`);
      return next(createError('AI returned invalid mind map format. Please try again.', 500));
    }

    await PDF.findByIdAndUpdate(pdfId, { cachedMindMap: JSON.stringify(mindMap) });

    res.json({ success: true, data: { mindMap, providerUsed: response.providerUsed } });
  } catch (error) { next(error); }
}

// ─── Podcast ────────────────────────────────────────────────────────────────

export async function generatePodcast(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!._id.toString();
    const { pdfId } = req.body;
    if (!pdfId) return next(createError('pdfId is required', 400));

    const pdf = await getPDFWithText(pdfId, userId);

    // Cache check — return cached script if available
    if (pdf.cachedPodcastScript) {
      logger.info(`[Podcast] Cache hit for ${pdfId}`);
      const lines = JSON.parse(pdf.cachedPodcastScript);
      return void res.json({
        success: true,
        data: {
          script: lines,
          audioAvailable: false,
          audioUrl: null,
          cached: true,
        },
      });
    }

    logger.info(`[Podcast] Generating for ${pdfId}`);

    // Run the multi-stage pipeline
    const lines = await buildPodcastPipeline(pdf.extractedText, pdf.originalName);

    if (lines.length === 0) {
      return next(createError('Failed to generate podcast script', 500));
    }

    // Cache the script
    await PDF.findByIdAndUpdate(pdfId, { cachedPodcastScript: JSON.stringify(lines) });

    // Generate audio
    const ttsAvailable = await checkEdgeTTSAvailable();
    let audioUrl: string | null = null;

    if (ttsAvailable) {
      try {
        logger.info(`[TTS] Generating audio for ${lines.length} lines`);
        const audioDir = path.resolve(env.UPLOAD_DIR, '../podcasts');
        if (!fs.existsSync(audioDir)) fs.mkdirSync(audioDir, { recursive: true });

        const segmentPaths: string[] = [];
        // Process sequentially to avoid spawning 30+ python processes
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          const segPath = path.join(audioDir, `${pdfId}-seg-${i}.mp3`);
          await generateTTSSegment(line.text, line.speaker, segPath);
          segmentPaths.push(segPath);
        }

        // Merge all segments into a single MP3 for easy playback
        const mergedPath = path.join(audioDir, `${pdfId}-merged.mp3`);
        const mergedBuffers = segmentPaths.map(sp => fs.readFileSync(sp));
        fs.writeFileSync(mergedPath, Buffer.concat(mergedBuffers));
        logger.info(`[TTS] Merged ${segmentPaths.length} segments into single file`);

        audioUrl = `/ai/podcast-audio/${pdfId}/stream`;
        const manifestPath = path.join(audioDir, `${pdfId}-manifest.json`);
        fs.writeFileSync(manifestPath, JSON.stringify({ segments: segmentPaths, lines }));
        logger.info(`[TTS] Audio generation complete for ${pdfId}`);
      } catch (ttsError: any) {
        logger.warn(`[TTS] Audio generation failed: ${ttsError.message}`);
      }
    } else {
      logger.warn('[TTS] edge-tts not available — returning script only');
    }

    res.json({
      success: true,
      data: {
        script: lines,
        audioAvailable: Boolean(audioUrl),
        audioUrl,
      },
    });
  } catch (error) { next(error); }
}

export async function servePodcastSegment(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { pdfId } = req.params;
    const audioDir = path.resolve(env.UPLOAD_DIR, '../podcasts');
    const mergedPath = path.join(audioDir, `${pdfId}-merged.mp3`);

    if (fs.existsSync(mergedPath)) {
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Accept-Ranges', 'bytes');
      return void res.sendFile(mergedPath);
    }

    // Fallback to manifest-based segment serving
    const manifestPath = path.join(audioDir, `${pdfId}-manifest.json`);
    if (!fs.existsSync(manifestPath)) return next(createError('Podcast audio not found', 404));

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
    const { seg } = req.query;
    const segIndex = parseInt(seg as string || '0', 10);
    const segPath = manifest.segments[segIndex];

    if (!segPath || !fs.existsSync(segPath)) return next(createError('Segment not found', 404));

    res.setHeader('Content-Type', 'audio/mpeg');
    res.sendFile(segPath);
  } catch (error) { next(error); }
}

// ─── Practice Quiz ────────────────────────────────────────────────────────────

export async function generateQuiz(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.user!._id.toString();
    const { pdfId, count = 5 } = req.body;
    if (!pdfId) return next(createError('pdfId is required', 400));

    const questionCount = Math.max(5, Math.min(20, Math.round(count)));

    const pdf = await getPDFWithText(pdfId, userId);

    // Cache check (only for default count to avoid cache bloat)
    if (questionCount === 5 && pdf.cachedQuizQuestions) {
      logger.debug(`[Quiz] Cache hit for ${pdfId}`);
      return void res.json({
        success: true,
        data: { questions: JSON.parse(pdf.cachedQuizQuestions), cached: true },
      });
    }

    const text = pdf.extractedText.slice(0, 20000);
    const response = await providerChain.chat(
      [
        {
          role: 'system',
          content: `You are an expert quiz generator. Create practice questions from the document below.
Output ONLY a valid JSON array. No markdown, no explanation, only JSON.

Each object:
{
  "id": "q1",
  "question": "Clear question testing understanding, not recall?",
  "options": ["A) option", "B) option", "C) option", "D) option"],
  "correctAnswer": "A",
  "explanation": "Why this is correct, referencing specific content from the document"
}

Generate ${questionCount} questions. Rules:
- Test understanding, not trivia — questions should require thinking
- Mix of definition, application, and reasoning
- Each explanation must reference the specific concept from the document
- Options must be plausible (not obviously wrong)
- Never test information not present in the document`,
        },
        {
          role: 'user',
          content: `Document content:\n\n${text}`,
        },
      ],
      { temperature: 0.3, maxTokens: Math.min(3000 + questionCount * 200, 8000) }
    );

    let questions;
    try {
      let raw = response.content.trim();
      if (raw.startsWith('```')) raw = raw.replace(/^```[a-z]*\n?/, '').replace(/\n?```$/, '');
      questions = JSON.parse(raw);
    } catch {
      return next(createError('AI returned invalid quiz format. Please try again.', 500));
    }

    // Cache only the default 5-question version
    if (questionCount === 5) {
      await PDF.findByIdAndUpdate(pdfId, { cachedQuizQuestions: JSON.stringify(questions) });
    }

    res.json({
      success: true,
      data: { questions, providerUsed: response.providerUsed },
    });
  } catch (error) { next(error); }
}

// ─── Provider Stats ─────────────────────────────────────────────────────────

export async function getProviderStats(req: AuthRequest, res: Response): Promise<void> {
  res.json({ success: true, data: { providers: providerChain.getStats() } });
}
