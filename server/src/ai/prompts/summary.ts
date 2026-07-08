export type SummaryType = 'short' | 'detailed' | 'bullet';

export function buildSummaryMessages(pdfText: string, summaryType: SummaryType) {
  const instructions: Record<SummaryType, string> = {
    short: `Generate a concise summary of this document in 3-5 sentences. Capture the main topic, key points, and conclusions.`,
    detailed: `Generate the ULTIMATE STUDY GUIDE from this document. This is an elite university revision sheet. Be extremely thorough.

Structure with these sections (use only those that are relevant):

## Learning Objectives
[5-8 specific, measurable outcomes]

## Core Concepts
[Define every important concept with concise 1-line definitions]

## Detailed Explanations
[Deep dive into each major topic with clear, connected explanations]

## Important Definitions
[Alphabetical term: definition pairs for exam-critical vocabulary]

## Algorithms / Processes
[Step-by-step breakdowns of any algorithms, procedures, or workflows]

## Worked Examples
[Concrete worked-through examples showing how concepts apply]

## Formula Sheet
[All relevant formulas with what each variable means]

## Important Numbers
[Key statistics, dates, thresholds, constants]

## Memory Tricks
[Mnemonic devices, analogies, and memory aids for hard-to-remember content]

## Common Mistakes
[Specific errors students make, with the correct understanding]

## Topic Relationships
[How different concepts connect — dependency maps, prerequisites]

## Frequently Asked Exam Questions
[Realistic exam questions with brief answer outlines]

## Multiple Choice Review
[10 rapid-fire multiple choice questions with answers in brackets]

## Long Answer Review
[3 open-ended questions testing deep understanding, with grading rubrics]

## Five-Minute Revision Sheet
**[CRITICAL] A rapid bullet-point summary of everything in 10 lines or fewer — for last-minute revision**

Format using clear markdown headings. Prioritize substance over style. Include specific facts, numbers, and details from the document. This should outperform any existing study guide platform.`,
    bullet: `Generate a structured bullet-point summary:

**Main Topic:** [one line]
**Key Points:**
• [point]
**Important Details:**
• [detail]
**Conclusions:**
• [conclusion]`,
  };

  // Short/bullet need less context; detailed gets more
  const maxChars = summaryType === 'detailed' ? 28_000 : 16_000;
  const pdfContent = pdfText.slice(0, maxChars);

  return [
    {
      role: 'system' as const,
      content: `You are an expert academic summarizer. Only use information present in the document.`,
    },
    {
      role: 'user' as const,
      content: `${instructions[summaryType]}\n\nDOCUMENT:\n${pdfContent}`,
    },
  ];
}
