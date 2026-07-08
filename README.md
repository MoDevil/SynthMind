# SynthMind — AI Study Platform

> Transform any PDF into an interactive study experience with AI-powered chat, summaries, mind maps, and podcasts.

## ✨ Features

| Feature | Description |
|---------|-------------|
| 📄 **PDF Library** | Upload, organize, rename, and search your PDFs |
| 🤖 **AI Chat** | Ask questions about your PDF — answers grounded in the document |
| 📝 **Smart Summary** | Short, detailed, or bullet-point summaries |
| 🧠 **Mind Map** | Interactive visual concept map |
| 🎙️ **Podcast** | Host × Expert audio conversation from any PDF |
| 🔐 **Auth** | JWT-based authentication with protected routes |

## 🚀 Quick Start

### Prerequisites
- Node.js 18+
- MongoDB (running locally)
- Python + edge-tts (for podcast audio): `pip install edge-tts`

### 1. Clone and install
```bash
git clone ...
cd SynthMind
npm run install:all
```

### 2. Configure environment
```bash
cp .env.example .env
# Edit .env with your API keys
```

### 3. Run (both server + client)
```bash
npm run dev
```

- Frontend: http://localhost:5173
- Backend: http://localhost:5000

## 🧩 Tech Stack

**Frontend**: React + Vite + TypeScript + Tailwind CSS + Zustand + react-pdf + ReactFlow

**Backend**: Node.js + Express + TypeScript + MongoDB (Mongoose)

**AI**: HuggingFace (DeepSeek/Qwen/GLM) → Gemini → Grok → OpenRouter

**TTS**: edge-tts (Microsoft Edge TTS)

## 📁 Project Structure

```
SynthMind/
├── client/          # React frontend
│   └── src/
│       ├── components/study/   # PDFViewer, ChatPanel, SummaryPanel, MindMapPanel, PodcastPanel
│       ├── pages/              # Landing, Login, Register, Dashboard, Study
│       ├── stores/             # Zustand stores (auth, pdf)
│       └── services/           # API client
├── server/          # Express backend
│   └── src/
│       ├── ai/                 # Provider chain + prompts
│       │   └── providers/      # HuggingFace, Gemini, Grok, OpenRouter
│       ├── controllers/        # Request handlers
│       ├── models/             # User, PDF (Mongoose)
│       ├── routes/             # Express routers
│       └── services/           # Storage, PDF parsing, TTS
└── .env             # Environment variables (not committed)
```

## 🔑 AI Provider Order

1. HuggingFace — `deepseek-ai/DeepSeek-V4-Pro` → `Qwen/Qwen3.6-35B-A3B` → `zai-org/GLM-5.2`
2. Gemini
3. Grok / Groq
4. OpenRouter

The app automatically falls back to the next provider on failure. To reorder, edit `server/src/ai/ProviderChain.ts`.

## 📡 API Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/auth/register` | No | Register |
| POST | `/api/auth/login` | No | Login |
| GET | `/api/auth/me` | Yes | Get current user |
| GET | `/api/pdfs` | Yes | List PDFs |
| POST | `/api/pdfs/upload` | Yes | Upload PDF |
| DELETE | `/api/pdfs/:id` | Yes | Delete PDF |
| PATCH | `/api/pdfs/:id/rename` | Yes | Rename PDF |
| GET | `/api/pdfs/:id/file` | Yes | Serve PDF file |
| GET | `/api/pdfs/:id/status` | Yes | Check processing status |
| POST | `/api/ai/chat` | Yes | AI chat |
| POST | `/api/ai/summary` | Yes | Generate summary |
| POST | `/api/ai/mindmap` | Yes | Generate mind map |
| POST | `/api/ai/podcast` | Yes | Generate podcast |

## 🎙️ Podcast Audio

Podcast audio requires `edge-tts`:
```bash
pip install edge-tts
```

Without it, the podcast script is generated but audio won't be available. The UI handles this gracefully with text-based playback.

## 🔧 Adding a New AI Provider

1. Create `server/src/ai/providers/MyProvider.ts` implementing `AIProvider`
2. Add it to the array in `server/src/ai/ProviderChain.ts`

That's it. No other changes needed.
