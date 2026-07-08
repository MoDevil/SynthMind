export type SummaryType = 'short' | 'detailed' | 'bullet';

export function buildSummaryMessages(pdfText: string, summaryType: SummaryType) {
  const instructions: Record<SummaryType, string> = {
    short: `Generate a concise summary of this document in 3-5 sentences. Capture the main topic, key points, and conclusions.`,
    detailed: `Generate a comprehensive summary. Include:
- Main topic and purpose
- Key arguments or findings
- Important details, statistics, or examples
- Conclusions and implications
Format using clear sections.`,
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
