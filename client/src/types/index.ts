// User types
export interface User {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

// PDF types
export type PDFStatus = 'uploading' | 'processing' | 'ready' | 'error';

export interface PDF {
  _id: string;
  originalName: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  status: PDFStatus;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;

  // Cached AI artifacts (persisted in DB)
  cachedSummaryShort?: string;
  cachedSummaryDetailed?: string;
  cachedSummaryBullet?: string;
  cachedMindMap?: string;
  cachedPodcastScript?: string;
  cachedQuizQuestions?: string;
}

// Chat types
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

// Summary types
export type SummaryType = 'short' | 'detailed' | 'bullet';

// Mind map types
export interface MindMapNode {
  id: string;
  label: string;
  children: MindMapNode[];
}

// Quiz types
export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
}

// Podcast types
export interface PodcastLine {
  speaker: 'HOST' | 'EXPERT';
  text: string;
}

export interface PodcastResult {
  script: PodcastLine[];
  audioAvailable: boolean;
  audioUrl: string | null;
}

// API response types
export interface ApiResponse<T = unknown> {
  success: boolean;
  message?: string;
  data?: T;
}
