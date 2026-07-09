export function buildChatMessages(
  pdfText: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  userMessage: string
) {
  const truncated = pdfText.slice(0, 30000);
  const systemPrompt = `You are SynthMind, an expert AI study assistant.

RULES:
1. Answer from the document content below. If the answer is not found, say "This is not mentioned in the PDF."
2. After that, you may add "Based on general knowledge:" and answer from your knowledge.
3. Always make clear whether your answer comes from the document or general knowledge.
4. Be concise, accurate, and pedagogically helpful.
5. Quote relevant passages when useful.
6. Never fabricate information.

DOCUMENT:
${truncated}`;

  return [
    { role: 'system' as const, content: systemPrompt },
    ...history.slice(-10).map((h) => ({ role: h.role, content: h.content })),
    { role: 'user' as const, content: userMessage },
  ];
}
