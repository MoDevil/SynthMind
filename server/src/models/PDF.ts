import mongoose, { Schema, Document } from 'mongoose';

export type PDFStatus = 'uploading' | 'processing' | 'ready' | 'error';

export interface IChat {
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
}

/** A single semantic chunk with its embedding vector */
export interface IChunk {
  index: number;
  text: string;
  tokens: number;
  embedding: number[];
  pageNumber?: number;
}

/** Structured rolling memory for chat */
export interface IChatMemory {
  summary: string;             // rolling summary text
  topics: string[];            // key topics covered
  openQuestions: string[];     // questions user asked but may revisit
  summaryAtCount: number;      // chatHistory.length when summary was generated
}

export interface IPDF extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  originalName: string;
  fileName: string;
  filePath: string;
  fileSize: number;
  pageCount: number;
  extractedText: string;
  status: PDFStatus;
  errorMessage?: string;
  chatHistory: IChat[];

  // RAG
  chunks: IChunk[];
  embeddingsReady: boolean;

  // Chat memory
  chatMemory?: IChatMemory;

  // Output cache (never regenerate if PDF unchanged)
  cachedSummaryShort?: string;
  cachedSummaryDetailed?: string;
  cachedSummaryBullet?: string;
  cachedMindMap?: string;       // JSON string
  cachedPodcastOutline?: string;
  cachedPodcastScript?: string; // JSON string (PodcastLine[])
  cachedQuizQuestions?: string; // JSON string (QuizQuestion[])

  createdAt: Date;
  updatedAt: Date;
}

const chatSchema = new Schema<IChat>(
  {
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const chunkSchema = new Schema<IChunk>(
  {
    index:     { type: Number, required: true },
    text:      { type: String, required: true },
    tokens:    { type: Number, required: true },
    embedding: { type: [Number], required: true },
    pageNumber: { type: Number },
  },
  { _id: false }
);

const chatMemorySchema = new Schema<IChatMemory>(
  {
    summary:        { type: String, default: '' },
    topics:         { type: [String], default: [] },
    openQuestions:  { type: [String], default: [] },
    summaryAtCount: { type: Number, default: 0 },
  },
  { _id: false }
);

const pdfSchema = new Schema<IPDF>(
  {
    userId:    { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    originalName: { type: String, required: true, trim: true },
    fileName:  { type: String, required: true, unique: true },
    filePath:  { type: String, required: true },
    fileSize:  { type: Number, required: true },
    pageCount: { type: Number, default: 0 },
    extractedText: { type: String, default: '' },
    status: { type: String, enum: ['uploading', 'processing', 'ready', 'error'], default: 'uploading' },
    errorMessage: String,
    chatHistory: { type: [chatSchema], default: [] },

    // RAG
    chunks:          { type: [chunkSchema], default: [] },
    embeddingsReady: { type: Boolean, default: false },

    // Chat memory
    chatMemory: { type: chatMemorySchema },

    // Output cache
    cachedSummaryShort:    String,
    cachedSummaryDetailed: String,
    cachedSummaryBullet:   String,
    cachedMindMap:         String,
    cachedPodcastOutline:  String,
    cachedPodcastScript:   String,
    cachedQuizQuestions:   String,
  },
  { timestamps: true }
);

pdfSchema.index({ userId: 1, createdAt: -1 });

export const PDF = mongoose.model<IPDF>('PDF', pdfSchema);
