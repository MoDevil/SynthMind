export function buildMindMapMessages(pdfText: string) {
  const pdfContent = pdfText.slice(0, 16_000); // ~4k tokens — enough for structure

  return [
    {
      role: 'system' as const,
      content: `You are an expert at analyzing documents and creating structured mind maps. 
You must respond ONLY with a valid JSON object. No markdown, no explanation, no code blocks — ONLY raw JSON.`,
    },
    {
      role: 'user' as const,
      content: `Analyze this PDF and generate a mind map as a JSON object.

The JSON must follow this exact structure:
{
  "id": "root",
  "label": "Main Topic",
  "children": [
    {
      "id": "node-1",
      "label": "Branch 1",
      "children": [
        {
          "id": "node-1-1",
          "label": "Sub-topic",
          "children": []
        }
      ]
    }
  ]
}

Rules:
- The root node should be the main topic of the PDF
- Create 4-8 main branches for major themes/sections
- Each branch can have 2-5 sub-nodes
- Maximum 3 levels deep
- Labels should be short (2-6 words)
- IDs must be unique strings
- Every node must have a "children" array (empty if no children)

PDF CONTENT:
${pdfContent}`,
    },
  ];
}

export interface MindMapNode {
  id: string;
  label: string;
  children: MindMapNode[];
}

export function parseMindMapResponse(raw: string): MindMapNode {
  // Strip markdown code blocks if AI wraps in them
  let cleaned = raw.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```[a-z]*\n?/, '').replace(/\n?```$/, '').trim();
  }

  const parsed = JSON.parse(cleaned);
  return parsed as MindMapNode;
}
