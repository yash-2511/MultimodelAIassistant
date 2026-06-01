# Multimodal AI Assistant

A full-stack Next.js + Express application for chatting with images, video, audio, PDFs, and Word documents in a single conversational interface. Backed by Google Gemini for vision and language, Groq Whisper for audio transcription, and a Retrieval-Augmented Generation pipeline powered by Pinecone — so every file you upload becomes a searchable knowledge base the AI draws on in real time.

## System Requirements

- Node.js 18 or newer
- FFmpeg installed on the host system
  - macOS: `brew install ffmpeg`
  - Ubuntu/Debian: `apt install ffmpeg`
  - Windows: `choco install ffmpeg`
- 4 GB RAM minimum, 8 GB recommended for video and batch workloads
- A Supabase project (free tier) — PostgreSQL database and object storage
- A Google AI Studio API key — Gemini vision, chat, and embeddings
- A Groq API key — Whisper audio transcription
- A Pinecone account (free serverless tier) — vector storage for RAG

## Setup

1. Clone the repository.
2. Install backend dependencies.
   - `cd backend`
   - `npm install`
3. Install frontend dependencies.
   - `cd ../frontend`
   - `npm install`
4. Copy the environment samples.
   - `cp backend/.env.example backend/.env`
   - `cp frontend/.env.example frontend/.env.local`
5. Configure Supabase.
   - Create a project at [supabase.com](https://supabase.com).
   - Go to **Settings → Storage**, create a bucket named `media`, and set it to public.
   - Copy the **Project URL** → `SUPABASE_URL`.
   - Copy the **service_role secret key** → `SUPABASE_SERVICE_KEY`.
   - Copy the **Session mode connection string** (port 5432) from **Settings → Database** → `DATABASE_URI`.
6. Configure Pinecone.
   - Create a free account at [app.pinecone.io](https://app.pinecone.io).
   - Create a Serverless index: name `media-rag`, dimensions `3072`, metric `cosine`, cloud AWS us-east-1.
   - Copy the API key → `PINECONE_API_KEY`.
7. Fill in `backend/.env` with all keys and connection strings (see Environment Variables below).
8. Set `NEXT_PUBLIC_API_URL=http://localhost:5000` in `frontend/.env.local`.
9. Start both apps.
   - Backend: `cd backend && npm run dev`
   - Frontend: `cd frontend && npm run dev`

The backend starts on `http://localhost:5000` and creates all PostgreSQL tables automatically on first run. The frontend starts on `http://localhost:3000`.

## Architecture

```mermaid
flowchart LR
  Browser[Client Browser] --> Next[Next.js 14 Frontend]
  Next --> Express[Express.js Backend]

  Express --> Vision[vision.js\nGemini wrapper]
  Express --> Video[video-processor.js\nFFmpeg]
  Express --> Audio[audio-processor.js\nGroq Whisper]
  Express --> Doc[extractor.js\nPDF · DOCX · Text]
  Express --> RAG[rag.js\nChunking · Embeddings]

  Vision --> Gemini[Google Gemini API\ngemini-2.0-flash\ngemini-embedding-2]
  Audio --> Groq[Groq API\nWhisper]
  Doc --> Gemini
  RAG --> Gemini
  RAG --> Pinecone[(Pinecone\n3072-dim vectors)]

  Express --> DB[(Supabase PostgreSQL\nconversations · messages\nmedia · chunk_registry)]
  Express --> Storage[(Supabase Storage\nfiles · thumbnails)]
```

## Docker

Both services ship with a `Dockerfile`. To run together:

```yaml
# docker-compose.yml (place at repo root)
version: '3.8'
services:
  backend:
    build: ./backend
    ports:
      - "5000:5000"
    env_file:
      - ./backend/.env

  frontend:
    build: ./frontend
    ports:
      - "3000:3000"
    environment:
      - NEXT_PUBLIC_API_URL=http://backend:5000
    depends_on:
      - backend
```

```bash
docker-compose up --build
```

The backend Dockerfile must install FFmpeg (`apt-get install -y ffmpeg`) for video and audio processing.

## Project Structure

```
├── backend/
│   ├── src/
│   │   ├── index.js                   # Express server, middleware, route registration
│   │   ├── config.js                  # Env variable loading and validation
│   │   ├── models/
│   │   │   └── database.js            # pg Pool, schema init, all DB helpers, TTL cache
│   │   ├── middleware/
│   │   │   └── upload.js              # Multer config, magic-byte file validation
│   │   ├── routes/
│   │   │   ├── chat.js                # SSE streaming chat + RAG orchestration
│   │   │   ├── conversations.js       # Conversation CRUD + Markdown/PDF export
│   │   │   ├── upload.js              # File upload, thumbnail generation, RAG trigger
│   │   │   ├── media.js               # Media metadata, 302-redirect serve, delete
│   │   │   ├── analyze.js             # Standalone image/video/audio/document analysis
│   │   │   ├── rag.js                 # RAG admin and status endpoints
│   │   │   └── health.js              # Health check
│   │   └── services/
│   │       ├── vision.js              # Gemini API: chat, vision, embeddings, title gen
│   │       ├── rag.js                 # Text chunking, embedding, Pinecone upsert/query
│   │       ├── rag-indexer.js         # Background indexing orchestrator (fire-and-forget)
│   │       ├── extractor.js           # Text extraction: PDF, DOCX, images, audio, video
│   │       ├── audio-processor.js     # Groq Whisper transcription, FFmpeg audio split
│   │       ├── video-processor.js     # FFmpeg frame extraction, scene-change detection
│   │       ├── image-processor.js     # Sharp thumbnail (300px) and LLM resize (800px)
│   │       ├── supabase-storage.js    # Supabase Storage SDK: upload, download, delete
│   │       ├── context-manager.js     # Conversation trimming for token budget
│   │       └── cleanup.js             # Scheduled cleanup of orphaned files
│
└── frontend/
    └── src/
        ├── app/
        │   ├── page.tsx                       # Root redirect to /new
        │   ├── new/page.tsx                   # New conversation entry point
        │   └── [conversationId]/page.tsx      # Active conversation page
        ├── components/
        │   ├── ConversationSidebar.tsx        # History + media gallery tab switcher
        │   ├── ChatWindow.tsx                 # Message list renderer
        │   ├── ChatMessage.tsx                # Message bubble with inline media thumbnails
        │   ├── MessageComposer.tsx            # Text input, drag-drop attach, send
        │   ├── MediaGallerySidebar.tsx        # Paginated media grid
        │   ├── MediaLightbox.tsx              # Full-screen media preview overlay
        │   ├── MediaPreview.tsx               # Inline image/video/audio renderer
        │   └── AppShell.tsx                   # Layout wrapper
        ├── hooks/
        │   ├── useChat.ts                     # All chat state and conversation management
        │   ├── useStreaming.ts                # SSE connection and token accumulation
        │   └── useMediaUpload.ts             # Upload progress tracking
        └── lib/
            ├── api.ts                         # All typed fetch/XHR API calls
            └── types.ts                       # Shared TypeScript interfaces
```

## API Documentation

| Method | Endpoint | Description | Request | Response |
| --- | --- | --- | --- | --- |
| GET | `/api/health` | Health and uptime check | None | `{ status, uptime, memoryUsage }` |
| POST | `/api/upload` | Upload a media file | `multipart/form-data` with `file` | `{ mediaId, thumbUrl, metadata }` |
| GET | `/api/upload/:id/index-status` | Poll RAG indexing progress | None | `{ mediaId, chunksIndexed, indexed }` |
| GET | `/api/chat/stream?conversationId=` | Open SSE stream for chat tokens | Query string | SSE `token`, `done`, `error` events |
| POST | `/api/chat` | Send a message, trigger Gemini stream | `{ conversationId, message, mediaIds }` | `{ conversationId, status }` |
| GET | `/api/conversations` | List all conversations | None | `{ conversations }` |
| GET | `/api/conversations/:id` | Fetch conversation, messages, and media | None | `{ conversation, messages, media }` |
| PATCH | `/api/conversations/:id` | Rename a conversation | `{ title }` | `{ updated: true }` |
| DELETE | `/api/conversations/:id` | Delete a conversation and its messages | None | `{ deleted: true }` |
| POST | `/api/conversations/export/:id` | Export as Markdown or PDF | `?format=markdown\|pdf` | Markdown text or PDF binary |
| GET | `/api/media/:id/info` | Media metadata JSON | None | Media record |
| GET | `/api/media/:id` | Download original file | None | 302 redirect to Supabase URL |
| GET | `/api/media/:id/thumb` | Download thumbnail | None | 302 redirect to Supabase URL |
| DELETE | `/api/media/:id` | Delete media from storage and DB | None | `{ deleted: true }` |
| POST | `/api/analyze/image` | Stream image analysis | `{ mediaId, prompt }` | SSE token stream |
| POST | `/api/analyze/video` | Start video analysis job | `{ mediaId, prompt }` | `{ jobId }` |
| POST | `/api/analyze/audio` | Start audio transcription job | `{ mediaId }` | `{ jobId }` |
| POST | `/api/analyze/document` | Analyze a document | `{ mediaId }` | `{ extracted, tables, text }` or `{ jobId }` |
| GET | `/api/jobs/:jobId` | Poll a background job | None | `{ status, progress, result, error }` |
| GET | `/api/rag/status/:mediaId` | RAG chunk count for a media file | None | `{ mediaId, chunkCount }` |

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Yes | — | Google AI Studio key |
| `GROQ_API_KEY` | Yes | — | Groq API key for Whisper |
| `SUPABASE_URL` | Yes | — | Supabase project URL |
| `SUPABASE_SERVICE_KEY` | Yes | — | Service role key (bypasses RLS) |
| `SUPABASE_BUCKET` | Yes | `media` | Storage bucket name |
| `DATABASE_URI` | Yes | — | PostgreSQL connection string |
| `PINECONE_API_KEY` | Yes | — | Pinecone API key |
| `PINECONE_INDEX_NAME` | Yes | `media-rag` | Pinecone index name |
| `PORT` | No | `5000` | Backend port |
| `NODE_ENV` | No | `development` | `development` or `production` |
| `MAX_IMAGE_SIZE_MB` | No | `20` | Image upload size cap |
| `MAX_VIDEO_SIZE_MB` | No | `100` | Video upload size cap |
| `MAX_AUDIO_SIZE_MB` | No | `50` | Audio upload size cap |
| `NEXT_PUBLIC_API_URL` | Yes | — | Frontend: backend base URL |

## Supported File Types

| Type | Extensions | Processing |
| --- | --- | --- |
| Images | jpg, png, gif, webp | Sharp thumbnail · Gemini vision analysis · OCR for RAG |
| Video | mp4, mov, webm, avi | FFmpeg frame extraction · scene detection · Gemini multi-frame |
| Audio | mp3, wav, m4a, ogg, flac | Groq Whisper transcription |
| PDF | pdf | pdf-parse text extraction → RAG |
| Word | docx, doc | Mammoth text extraction → RAG |
| Plain text | txt, md, csv | Direct read → RAG |

## Known Limitations

- Video uploads are capped at 100 MB.
- Video thumbnail generation is asynchronous and may not be ready immediately after upload.
- Audio files over 25 MB are chunked via FFmpeg before Whisper submission.
- The SSE streaming connection is process-local; horizontal scaling requires sticky sessions or a Redis pub/sub layer.
- No authentication layer is implemented. All conversations and media are accessible to anyone with the server URL.

## Performance Notes

- Designed for single-instance deployments on machines with 8 GB RAM; 4 GB is the practical minimum.
- Media processing (frames, embeddings, transcription) runs sequentially to avoid memory spikes.
- The in-process TTL cache (30-second expiry) eliminates redundant database round-trips for hot paths.
- File bytes are never proxied through Express — media routes issue 302 redirects to Supabase public URLs.