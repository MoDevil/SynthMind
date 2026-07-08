import { providerChain } from '../ProviderChain';
import { chunkText } from '../../services/embeddings.service';
import { logger } from '../../utils/logger';

export interface PodcastLine {
  speaker: 'ALEX' | 'MORGAN';
  text: string;
}

// ─── Stage 1: Per-chunk educational notes ───────────────────────────────────

async function extractChunkNotes(
  chunk: string,
  chunkIndex: number,
  totalChunks: number
): Promise<string> {
  const response = await providerChain.chat(
    [
      {
        role: 'system',
        content: `You are extracting teaching material from a document excerpt for a podcast script.
Output concise structured notes with:
- Core concepts (with one-line definitions)
- Key facts, numbers, dates
- Surprising or counterintuitive points
- Good analogy opportunities — everyday situations a 16-year-old would relate to
- Natural conversational hooks — interesting angles that spark discussion
Keep it under 300 words. No fluff.`,
      },
      {
        role: 'user',
        content: `Excerpt ${chunkIndex + 1} of ${totalChunks}:\n\n${chunk}`,
      },
    ],
    { temperature: 0.2, maxTokens: 512 }
  );
  return response.content;
}

// ─── Stage 2: Build merged lecture outline ───────────────────────────────────

async function buildLectureOutline(
  notes: string[],
  pdfTitle: string
): Promise<string> {
  const mergedNotes = notes
    .map((n, i) => `=== Section ${i + 1} Notes ===\n${n}`)
    .join('\n\n');

  const response = await providerChain.chat(
    [
      {
        role: 'system',
        content: `You are a curriculum designer creating a podcast lecture outline.
Merge the section notes into a single coherent lecture structure.
Format:
TITLE: [compelling educational podcast title]
LEARNING_GOALS: [3-4 bullet points]
SECTIONS:
  1. [Section name] — [1-2 sentence teaching plan + 1 analogy idea]
  2. ...
KEY_EXAMPLES: [3-5 concrete examples to use]
CLOSING_INSIGHT: [one "aha moment" to end with]
Be specific. Use actual content from the notes.`,
      },
      {
        role: 'user',
        content: `Document: "${pdfTitle}"\n\n${mergedNotes.slice(0, 8000)}`,
      },
    ],
    { temperature: 0.3, maxTokens: 1024 }
  );
  return response.content;
}

// ─── Stage 3: Generate podcast script from outline ───────────────────────────

async function generateScript(outline: string): Promise<string> {
  const response = await providerChain.chat(
    [
      {
        role: 'system',
        content: `You are writing a podcast script for an educational platform in the style of Google's NotebookLM.

Speakers: ALEX (curious, relatable host) and MORGAN (expert who makes things click with analogies).
They are two smart friends having a genuine conversation — not a Q&A session.

ABSOLUTE RULES — violations will break the audio pipeline:
✗ Never write "Great question!" "Excellent!" "Fascinating!" or any hollow filler
✗ Never have ALEX ask "Can you explain..." — ALEX makes observations, not interview questions
✗ No more than 3 consecutive lines from one speaker
✗ Each line should be 1-2 short spoken sentences (max 3)

NOTEBOOKLM-STYLE CONVERSATION:
✓ Start with a hook: "Okay so this paper is about X, and honestly it's wild"
✓ Speakers finish each other's thoughts and build on previous points
✓ Natural reactions: "Oh interesting", "Wait, so what you're saying is...", "Right, because..."
✓ Mini-aha moments: "Oh I get it — so X is really just a fancy way of saying Y"
✓ Occasional playful disagreement or pushing back for clarity
✓ Seamless topic transitions — "That reminds me of..." or "So speaking of..."
✓ End with a satisfying wrap-up: "So the big takeaway is..."

REQUIRED ELEMENTS:
✓ Build intuition BEFORE introducing any formula or definition
✓ Every major concept gets one concrete real-world example
✓ Mini-recap every 8-10 exchanges
✓ At least one analogy accessible to a 16-year-old
✓ Specific facts/numbers from the outline where available
✓ Progressive teaching — each exchange builds on the previous

FORMAT (strict — one line per exchange):
[ALEX]: text here
[MORGAN]: text here

Aim for 35-45 exchanges (70-90 lines). This becomes a ~15-20 minute podcast.`,
      },
      {
        role: 'user',
        content: `Generate the podcast script based on this outline:\n\n${outline}`,
      },
    ],
    { temperature: 0.75, maxTokens: 4096 }
  );
  return response.content;
}

// ─── Parser ─────────────────────────────────────────────────────────────────

export function parsePodcastScript(raw: string): PodcastLine[] {
  const lines = raw.split('\n').filter((l) => l.trim());
  const result: PodcastLine[] = [];

  for (const line of lines) {
    const alexMatch = line.match(/^\[ALEX\]:\s*(.+)/);
    const morganMatch = line.match(/^\[MORGAN\]:\s*(.+)/);
    // Also handle legacy HOST/EXPERT format
    const hostMatch = line.match(/^\[HOST\]:\s*(.+)/);
    const expertMatch = line.match(/^\[EXPERT\]:\s*(.+)/);

    if (alexMatch) result.push({ speaker: 'ALEX', text: alexMatch[1].trim() });
    else if (morganMatch) result.push({ speaker: 'MORGAN', text: morganMatch[1].trim() });
    else if (hostMatch) result.push({ speaker: 'ALEX', text: hostMatch[1].trim() });
    else if (expertMatch) result.push({ speaker: 'MORGAN', text: expertMatch[1].trim() });
  }

  return result;
}

// ─── Main pipeline ───────────────────────────────────────────────────────────

/**
 * Full podcast generation pipeline:
 * Text → chunks → notes (queued) → outline → script → PodcastLine[]
 */
export async function buildPodcastPipeline(
  pdfText: string,
  pdfTitle: string
): Promise<PodcastLine[]> {
  // Chunk with larger windows for podcast (more context per chunk)
  const chunks = chunkText(pdfText, 500, 50);

  // Limit to 6 chunks to cap cost; select evenly distributed
  const selected = selectRepresentativeChunks(chunks, 6);
  logger.info(`[Podcast] ${chunks.length} chunks → ${selected.length} selected for notes`);

  // Stage 1: extract notes with concurrency=2 to avoid rate limits
  const notesArray: string[] = [];
  for (let i = 0; i < selected.length; i += 2) {
    const batch = selected.slice(i, i + 2);
    const batchNotes = await Promise.all(
      batch.map((chunk, j) => extractChunkNotes(chunk, i + j, selected.length))
    );
    notesArray.push(...batchNotes);
  }
  logger.info(`[Podcast] Stage 1 complete: ${notesArray.length} notes extracted`);

  // Stage 2: merge into outline
  const outline = await buildLectureOutline(notesArray, pdfTitle);
  logger.info(`[Podcast] Stage 2 complete: outline built`);

  // Stage 3: generate script
  const rawScript = await generateScript(outline);
  logger.info(`[Podcast] Stage 3 complete: script generated`);

  const lines = parsePodcastScript(rawScript);
  logger.info(`[Podcast] Parsed ${lines.length} dialogue lines`);

  return lines;
}

/** Select n evenly-spaced chunks from the array */
function selectRepresentativeChunks(chunks: string[], n: number): string[] {
  if (chunks.length <= n) return chunks;
  const step = (chunks.length - 1) / (n - 1);
  return Array.from({ length: n }, (_, i) => chunks[Math.round(i * step)]);
}
