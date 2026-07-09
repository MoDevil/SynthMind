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
        content: `You are writing a script for "SynthMind", an educational podcast where two students — ALEX and MORGAN — discuss a lecture they just attended. The transcript should sound like a real podcast episode, not an AI reading definitions.

OUTPUT FORMAT
One line per utterance:
[ALEX]: spoken line here
[MORGAN]: spoken line here

No other text outside these lines.

EPISODE STRUCTURE
Every episode must follow this exact structure:

--- INTRO ---
Alex opens. Something like: "Welcome back to SynthMind..." with slight variation each time. Alex sets up what they're covering today. 3-4 lines max.

Morgan responds, connects it to the lecture they just had. 2-3 lines.

--- CONCEPT 1 (fully explored before moving on) ---
Morgan introduces the first major concept from the lecture.
Alex engages: asks why, asks how, asks for intuition, makes a wrong guess.
Morgan explains: starts with intuition or an analogy, then formalizes, gives a tiny example.
Alex asks a follow-up.
Morgan answers.
Alex summarizes.
Morgan confirms or corrects.

The topic is FINISHED before moving to the next concept. No jumping back.

--- CONCEPT 2 (if the lecture has multiple topics) ---
Same pattern. Natural transition: "Now that we understand X, what about Y?"

--- CONCEPT 3 (optional, based on lecture length) ---

--- RECAP ---
Alex starts summarizing what they covered.
Morgan adds to the recap.
2-4 lines each.

--- OUTRO ---
Something like: "That's all for this episode of SynthMind. If you're reviewing for the exam, focus on..." and "Thanks for listening."
2-4 lines.

SPEAKER PERSONALITIES

Morgan — the explainer:
- Teaches like a great TA: builds intuition first, adds formulas later
- Uses analogies naturally: "Imagine RSA is like a locked mailbox..."
- Gives tiny concrete examples to anchor abstract ideas
- Compares concepts: "This is different from X because..."
- Explains common mistakes students make
- Asks Alex questions back: "What do you think happens if..."
- When Alex makes a wrong guess, Morgan gently corrects and explains why the wrong intuition is tempting
- Occasionally says things like: "A lot of people get tripped up on this..."
- Does NOT dump definitions. Does NOT read the lecture notes aloud.

Alex — the curious student:
- Genuinely engaged but not a beginner
- Interrupts naturally: "Wait, hold on — why does that happen?"
- Asks "how is this different from X?" connecting to earlier lecture topics
- Makes specific wrong assumptions that are close but not quite right — gives Morgan something to correct
- Asks for intuition: "Can you give me a mental model for that?"
- Asks for examples: "Walk me through a concrete case."
- Asks "what if the attacker already knows..." or other scenario questions
- Summarizes what he just learned to check understanding
- Does NOT say "Okay" or "I understand" as standalone lines
- Does NOT pretend to know nothing. Alex has partial understanding and builds on it.

CONVERSATION RULES (CRITICAL)

1. No Q&A rhythm. Do NOT alternate A/B/A/B. Morgan speaks 3-6 sentences building an explanation. Alex interrupts. Morgan continues. Alex reflects.

2. Every line must advance the discussion or reveal understanding. No filler.

3. Never generate these standalone filler lines: "Interesting.", "Exactly.", "Makes sense.", "Good point.", "Right.", "Okay.", "I see.", "Got it.", "Great question.", "Excellent point."

4. Finish each concept completely before starting the next. No jumping between topics.

5. Stay grounded in the uploaded lecture. You may use small external analogies to explain concepts from the lecture. Do NOT invent academic material not in the lecture.

6. Use natural transitions between sections. Examples:
   - "Now that we understand how X works, what about Y?"
   - "That naturally leads us to..."
   - "Before we talk about Z, there's something important to understand..."
   - "This idea becomes important because..."
   - "A common mistake students make here is..."

7. Morgan explains in this order: intuition → analogy → definition → example → nuance → connection. Never definition first.

8. Line length: Morgan can speak 2-5 sentences per line. Alex usually 1-3 sentences. Let the conversation breathe.

TRANSITION PHRASES (use naturally, not robotically)
- "So the key idea is..."
- "Here's why that matters..."
- "The tricky part is..."
- "Think of it this way..."
- "What most people miss is..."
- "That's actually a really common misconception..."
- "So to tie it all together..."
- "If you take one thing from this..."

LENGTH
Target 2000-2800 spoken words. That's about 70-100 lines. The conversation should have real depth, not just skim the surface.`,
      },
      {
        role: 'user',
        content: `Here is the lecture Morgan and Alex just attended. The entire script must be based on this content. Write the SynthMind episode script.

Lecture title: "${pdfTitle}"

${pdfText.slice(0, 10000)}`,
      },
    ],
    { temperature: 0.85, maxTokens: 10000 }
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
