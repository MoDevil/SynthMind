import { IChatMemory, IChat } from '../models/PDF';
import { providerChain } from '../ai/ProviderChain';
import { logger } from '../utils/logger';

const SUMMARY_TRIGGER_COUNT = 12; // regenerate summary after this many new messages
const WINDOW_SIZE = 4;            // keep last 2 user + 2 assistant

/**
 * Returns true if we should regenerate the conversation summary.
 */
export function shouldSummarize(
  chatHistory: IChat[],
  memory?: IChatMemory
): boolean {
  const lastSummaryAt = memory?.summaryAtCount ?? 0;
  const newMessages = chatHistory.length - lastSummaryAt;
  return newMessages >= SUMMARY_TRIGGER_COUNT;
}

/**
 * Generate a structured conversation summary using the LLM.
 * Runs a cheap, concise summarization prompt.
 */
export async function generateChatSummary(
  pdfTitle: string,
  chatHistory: IChat[],
  existingMemory?: IChatMemory
): Promise<IChatMemory> {
  const historyText = chatHistory
    .map((m) => `${m.role === 'user' ? 'Student' : 'Assistant'}: ${m.content}`)
    .join('\n');

  const existingSummary = existingMemory?.summary
    ? `\nExisting summary to update:\n${existingMemory.summary}`
    : '';

  const response = await providerChain.chat(
    [
      {
        role: 'system',
        content: `You are a conversation memory summarizer for a PDF study tool.
Output ONLY a JSON object with these fields:
{
  "summary": "2-4 sentence narrative of what has been discussed",
  "topics": ["topic1", "topic2"],
  "openQuestions": ["unanswered or partially answered questions"]
}
No markdown. No explanation. Only JSON.`,
      },
      {
        role: 'user',
        content: `PDF: "${pdfTitle}"${existingSummary}\n\nConversation:\n${historyText.slice(0, 6000)}`,
      },
    ],
    { temperature: 0.1, maxTokens: 512 }
  );

  try {
    let raw = response.content.trim();
    if (raw.startsWith('```')) raw = raw.replace(/^```[a-z]*\n?/, '').replace(/\n?```$/, '');
    const parsed = JSON.parse(raw);
    return {
      summary:        parsed.summary || '',
      topics:         Array.isArray(parsed.topics) ? parsed.topics : [],
      openQuestions:  Array.isArray(parsed.openQuestions) ? parsed.openQuestions : [],
      summaryAtCount: chatHistory.length,
    };
  } catch {
    logger.warn('[ChatMemory] Failed to parse summary JSON, using plain text');
    return {
      summary:        response.content.slice(0, 500),
      topics:         [],
      openQuestions:  [],
      summaryAtCount: chatHistory.length,
    };
  }
}

/**
 * Build the messages array for a chat request.
 * Uses RAG-retrieved chunks instead of full PDF text.
 * Keeps token usage minimal.
 */
export function buildChatContext(
  pdfTitle: string,
  relevantChunks: Array<{ text: string; score: number; pageNumber?: number }>,
  chatHistory: IChat[],
  memory: IChatMemory | undefined,
  userMessage: string
) {
  // Build context from retrieved chunks with page references
  const context = relevantChunks
    .map((c, i) => {
      const pageRef = c.pageNumber ? ` [Page ${c.pageNumber}]` : '';
      return `[Excerpt ${i + 1}]${pageRef}\n${c.text}`;
    })
    .join('\n\n---\n\n');

  // Build rolling memory block
  let memoryBlock = '';
  if (memory?.summary) {
    memoryBlock += `\n\n## Conversation So Far\n${memory.summary}`;
    if (memory.topics.length) {
      memoryBlock += `\nTopics covered: ${memory.topics.join(', ')}`;
    }
    if (memory.openQuestions.length) {
      memoryBlock += `\nOpen questions: ${memory.openQuestions.join('; ')}`;
    }
  }

  // Sliding window — last WINDOW_SIZE messages
  const recentHistory = chatHistory.slice(-WINDOW_SIZE);

  const systemPrompt = `You are SynthMind, an expert AI tutor helping a student study a PDF document.

## Document: "${pdfTitle}"

## Relevant Document Excerpts
${context || '(No specific excerpts retrieved — answer from general document knowledge if available)'}
${memoryBlock}

## Rules
1. Answer from the document excerpts above. If the answer is not in the excerpts, say so clearly.
2. If you know from general knowledge, state it after: "Based on general knowledge:"
3. Be concise, accurate, and pedagogically helpful.
4. Quote or reference specific excerpts when useful.
5. Never fabricate information from the document.`;

  return [
    { role: 'system' as const, content: systemPrompt },
    ...recentHistory.map((h) => ({ role: h.role, content: h.content })),
    { role: 'user' as const, content: userMessage },
  ];
}
