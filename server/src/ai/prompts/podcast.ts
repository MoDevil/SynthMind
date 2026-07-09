import { providerChain } from '../ProviderChain';
import { chunkText } from '../../services/embeddings.service';
import { logger } from '../../utils/logger';

export interface PodcastLine {
  speaker: 'ALEX' | 'MORGAN';
  text: string;
}

async function extractChunkNotes(
  chunk: string,
  chunkIndex: number,
  totalChunks: number
): Promise<string> {
  const response = await providerChain.chat(
    [
      {
        role: 'system',
        content: `Extract teaching material for a podcast script. Output concise notes:
- Core concepts with definitions
- Key facts, numbers, dates
- Confusing or tricky points students struggle with
- Good analogies or examples
- Natural discussion hooks`,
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

async function generateScript(pdfText: string, pdfTitle: string): Promise<string> {
  const response = await providerChain.chat(
    [
      {
        role: 'system',
        content: `Write a podcast script between two friends, ALEX and MORGAN, having a genuine conversation about the document below.

OUTPUT FORMAT — strictly this format, one line per utterance:
[ALEX]: spoken line here
[MORGAN]: spoken line here

STYLE — Socratic and natural:
- They are trying to UNDERSTAND the material together, not present it
- ALEX is sharp but skeptical — asks "why", "how", "wait, but what about..."
- MORGAN is the intuitive explainer — finds analogies, clarifies confusion
- They go back and forth naturally, not in predictable A/B patterns
- They sometimes talk over each other, have "aha" moments, or change their mind
- Sometimes one speaker goes quiet while the other elaborates
- They use everyday language: "Right", "Exactly", "Hmm", "But here's the thing"
- Wit and mild humor are welcome when appropriate

ABSOLUTE RULES:
- NO "Great question!" "Excellent point" or similar filler reactions
- NO reading the document or slide content aloud
- NO predictable turn-taking (avoid A/B/A/B patterns)
- Each line = 1-3 short sentences (under 30 words generally)
- Total: 25-30 exchanges (50-60 lines) for a ~10-12 minute conversation
- No more than 3 consecutive lines from the same speaker

THE STRUCTURE:
1. Hook: What makes this interesting? Start somewhere specific and surprising, not "today we'll discuss..."
2. Explore: Build understanding piece by piece — ALEX pushes back, MORGAN finds analogies
3. Connect: Link concepts to familiar ideas or earlier parts of the conversation
4. Wrap: One clear takeaway that feels earned

Keep it tight. Every line should advance understanding or reveal something.`,
      },
      {
        role: 'user',
        content: `Document: "${pdfTitle}"\n\n${pdfText.slice(0, 9000)}`,
      },
    ],
    { temperature: 0.8, maxTokens: 4096 }
  );
  return response.content;
}

function stripMarkdownCodeBlocks(raw: string): string {
  return raw.replace(/```[\w]*\n?/g, '').replace(/~~~[\w]*\n?/g, '');
}

function stripLeadingJunk(lines: string[]): string[] {
  const firstDialogueIdx = lines.findIndex(
    (l) => /^\[?(ALEX|MORGAN|HOST|EXPERT)\]?:/.test(l.trim())
  );
  if (firstDialogueIdx > 0) {
    return lines.slice(firstDialogueIdx);
  }
  return lines;
}

function parseLines(lines: string[], regex: RegExp): PodcastLine[] {
  const result: PodcastLine[] = [];
  for (const line of lines) {
    const match = line.trim().match(regex);
    if (!match) continue;
    const speakerLabel = match[1];
    const speaker = (speakerLabel === 'HOST' || speakerLabel === 'EXPERT' || speakerLabel === 'ALEX') ? 'ALEX' : 'MORGAN';
    result.push({ speaker, text: match[2].trim() });
  }
  return result;
}

export function parsePodcastScript(raw: string): PodcastLine[] {
  const cleaned = stripMarkdownCodeBlocks(raw);
  let lines = cleaned.split('\n').filter((l) => l.trim());
  lines = stripLeadingJunk(lines);

  // Primary format: [ALEX]: text or [MORGAN]: text
  let result = parseLines(lines, /^\[(ALEX|MORGAN|HOST|EXPERT)\]:\s*(.+)/);
  if (result.length >= 3) return result;

  // Fallback 1: ALEX: text or MORGAN: text (no brackets)
  result = parseLines(lines, /^(ALEX|MORGAN|HOST|EXPERT):\s*(.+)/);
  if (result.length >= 3) return result;

  // Fallback 2: **ALEX**: text or - ALEX: text
  result = parseLines(lines, /^(?:\*\*|-|–)\s*(ALEX|MORGAN|HOST|EXPERT)\s*(?::|–)\s*(.+)/);
  if (result.length >= 3) return result;

  // Fallback 3: any remaining line with speaker label + text (lax)
  result = parseLines(lines, /(ALEX|MORGAN|HOST|EXPERT)\s*[:–]\s*(.+)/);
  if (result.length >= 3) return result;

  return [];
}

export async function buildPodcastPipeline(
  pdfText: string,
  pdfTitle: string
): Promise<PodcastLine[]> {
  const chunks = chunkText(pdfText, 500, 50);
  const selected = selectRepresentativeChunks(chunks, 4);
  logger.info(`[Podcast] ${chunks.length} chunks → ${selected.length} selected`);

  const notesArray: string[] = [];
  for (let i = 0; i < selected.length; i += 2) {
    const batch = selected.slice(i, i + 2);
    const batchNotes = await Promise.all(
      batch.map((chunk, j) => extractChunkNotes(chunk, i + j, selected.length))
    );
    notesArray.push(...batchNotes);
  }
  logger.info(`[Podcast] Notes extracted: ${notesArray.length}`);

  const contextNotes = notesArray.join('\n\n');
  const combinedText = `Document: ${pdfTitle}\n\nKey excerpts:\n${contextNotes.slice(0, 5000)}\n\n${pdfText.slice(0, 6000)}`;

  const rawScript = await generateScript(combinedText, pdfTitle);
  logger.info(`[Podcast] Raw script (first 300 chars): ${rawScript.slice(0, 300).replace(/\n/g, '\\n')}`);

  const lines = parsePodcastScript(rawScript);
  logger.info(`[Podcast] Parsed ${lines.length} dialogue lines`);

  if (lines.length < 3) {
    logger.error(`[Podcast] Parser yielded only ${lines.length} lines — raw length=${rawScript.length}`);
  }

  return lines;
}

function selectRepresentativeChunks(chunks: string[], n: number): string[] {
  if (chunks.length <= n) return chunks;
  const step = (chunks.length - 1) / (n - 1);
  return Array.from({ length: n }, (_, i) => chunks[Math.round(i * step)]);
}
