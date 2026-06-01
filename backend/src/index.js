import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import uploadRouter from './routes/upload.js';
import analyzeRouter from './routes/analyze.js';
import mediaRouter from './routes/media.js';
import healthRouter from './routes/health.js';
import phase2Router from './routes/phase2.js';
import chatRouter from './routes/chat.js';
import conversationsRouter from './routes/conversations.js';
import ragRouter from './routes/rag.js';           // NEW: RAG admin endpoints

import { initDatabase } from './models/database.js';
import { startCleanupScheduler } from './services/cleanup.js';
import { port } from './config.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(helmet());
app.use(cors());
app.use(morgan('dev'));
app.use(express.json({ limit: '1mb' }));

// routes
app.use('/api/upload', uploadRouter);
app.use('/api/analyze', analyzeRouter);
app.use('/api/media', mediaRouter);
app.use('/api/health', healthRouter);
app.use('/api', phase2Router);
app.use('/api/chat', chatRouter);
app.use('/api/conversations', conversationsRouter);
app.use('/api/rag', ragRouter);                   // NEW

// ensure upload/thumbnail/frame folders exist (legacy local paths)
const uploadDir = path.join(__dirname, '..', '..', 'uploads');
const thumbDir  = path.join(__dirname, '..', '..', 'thumbnails');
const frameDir  = path.join(__dirname, '..', '..', 'frames');
[uploadDir, thumbDir, frameDir].forEach((d) => {
  try { fs.mkdirSync(d, { recursive: true }); } catch (e) {}
});

// init PostgreSQL connection (also creates media_chunks + chunk_registry tables)
await initDatabase();
startCleanupScheduler();

app.use((error, req, res, next) => {
  const isParseError = error?.type === 'entity.parse.failed';
  const status = error.statusCode || error.status || (isParseError ? 400 : 500);
  console.error(error.message || error);
  res.status(status).json({
    error: true,
    code: error.code || (isParseError ? 'INVALID_JSON' : 'INTERNAL_SERVER_ERROR'),
    message: isParseError
      ? 'Invalid JSON body. Please check request payload syntax.'
      : (error.message || 'Unexpected error'),
  });
});

app.listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`);
});