export type SummaryType = 'short' | 'detailed' | 'bullet';

export function buildSummaryMessages(pdfText: string, summaryType: SummaryType) {
  const instructions: Record<SummaryType, string> = {
    short: `Generate a concise summary in 3-5 sentences: the main topic, key points, and conclusions.`,

    detailed: `Generate the ULTIMATE STUDY GUIDE from the document below. Leave nothing important out.

Structure with these sections (use only relevant ones — be thorough in each):

## Learning Objectives
[5-8 specific, measurable outcomes a student should achieve]

## Core Concepts
[Define every important concept with concise 1-line definitions. Include ALL major ideas.]

## Detailed Explanations
[Deep dive into each major topic with clear, connected explanations. Use examples. Show relationships. This is the main content — make it complete.]

## Important Definitions
[Alphabetical term: definition pairs for exam-critical vocabulary. Include every technical term.]

## Algorithms / Processes
[Step-by-step breakdowns of any algorithms, procedures, or workflows. Number each step.]

## Worked Examples
[Concrete worked-through examples showing how concepts apply. Show the thinking process. Include intermediate steps.]

## Formula Sheet
[All relevant formulas with what each variable means, units, and when to use each formula.]

## Important Numbers
[Key statistics, dates, thresholds, constants — every specific number from the document]

## Tables
[Present data, comparisons, or classifications as markdown tables when it improves clarity]

## Topic Relationships
[How different concepts connect — dependency maps, prerequisites, cause-effect links]

## Common Mistakes
[Specific errors students make with each concept, and the correct understanding]

## Memory Tricks
[Mnemonic devices, analogies, and memory aids for hard-to-remember content]

## Exam Preparation
[What to focus on, typical exam question patterns, time management tips for this topic]

## Practice Questions
[5 realistic questions with answer outlines — mix of definition, application, and analysis]

## Five-Minute Revision
[Everything above compressed into 10 rapid bullet points — for last-minute review]

IMPORTANT RULES:
- Include ALL specific facts, numbers, formulas, and definitions from the document
- Never add information not present in the document
- Use markdown headings, tables, and formatting for clarity
- Prioritize substance over style — complete coverage is the goal
- A student should be able to study ONLY this guide and be well-prepared`,

    bullet: `Generate a structured bullet-point revision sheet from the document below.

Structure with these sections (use only those relevant):

## Learning Objectives
• [objective 1]
• [objective 2]

## Main Topics
• [topic 1] — [one-line description]
• [topic 2] — [one-line description]

## Core Concepts
• [concept]: [definition]
• [concept]: [definition]

## Important Definitions
• [term]: [definition]
• [term]: [definition]

## Key Facts
• [fact with specific number/date if applicable]
• [fact]

## Algorithms / Processes
• Step 1: [action]
• Step 2: [action]

## Formulas
• [formula] — [what it calculates] — [variable meanings]

## Examples
• [brief example illustrating a concept]

## Key Comparisons
• [A] vs [B]: [key difference]
• [A] vs [B]: [key difference]

## Exam Tips
• [tip]
• [tip]

## Quick Revision
• [single most important takeaway]
• [single most important takeaway]
• [single most important takeaway]

RULES:
- Every bullet must be concise (1-2 lines max)
- Include ALL specific numbers, formulas, and definitions from the document
- Group related bullets under clear section headings
- Never add information not present in the document
- This should be printable as a one-page revision sheet`,
  };

  const maxChars = summaryType === 'detailed' ? 32_000 : 16_000;
  const pdfContent = pdfText.slice(0, maxChars);

  return [
    {
      role: 'system' as const,
      content: `You are an expert academic summarizer. Only use information present in the document. Be thorough and precise.`,
    },
    {
      role: 'user' as const,
      content: `${instructions[summaryType]}\n\nDOCUMENT:\n${pdfContent}`,
    },
  ];
}
