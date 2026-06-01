/**
 * routes/chat.js
 *
 * RAG-enhanced chat route.
 *
 * Changes from original:
 *   1. Before generating a response, retrieve semantically relevant chunks
 *      from Pinecone for the current query.
 *   2. Inject retrieved context into the system prompt as a grounding block.
 *   3. Conversation memory is preserved in Supabase-Postgres exactly as before
 *      (full message history per conversation_id).
 *   4. trimConversation now uses a smarter summary strategy that preserves
 *      the RAG context window budget.
 */

import express from 'express';
import { randomUUID } from 'crypto';
import {
  analyzeImage, analyzeMultipleImages, analyzeVideoFrames,
  analyzeDocument, chatTextWithContext, generateConversationTitle
} from '../services/vision.js';
import { transcribeAudio } from '../services/audio-processor.js';
import {
  ensureConversation, insertMessage, getMessages,
  getMedia, updateConversationTitle
} from '../models/database.js';
import { trimConversation } from '../services/context-manager.js';
import { resizeForLLM } from '../services/image-processor.js';
import { extractMetadata, extractFrames } from '../services/video-processor.js';
import { retrieveContext } from '../services/rag.js';
import { downloadFromStorage } from '../services/supabase-storage.js';
import os from 'os';

const router = express.Router();
const connections = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForConnection(conversationId, timeoutMs = 1500, intervalMs = 50) {
  const started = Date.now();
  let connection = connections.get(conversationId);
  while (!connection && (Date.now() - started) < timeoutMs) {
    await sleep(intervalMs);
    connection = connections.get(conversationId);
  }
  return connection || null;
}

function sendSse(connection, payload) {
  connection.write(`data: ${JSON.stringify(payload)}\n\n`);
}

async function pipeStreamToConnection(stream, connection) {
  let fullResponse = '';
  try {
    for await (const chunk of stream) {
      const text = typeof chunk?.text === 'function' ? chunk.text() : String(chunk?.text || '');
      if (text) {
        fullResponse += text;
        sendSse(connection, { type: 'token', content: text });
        await sleep(8);
      }
    }
    sendSse(connection, { type: 'done', content: fullResponse });
    return fullResponse;
  } catch (error) {
    sendSse(connection, { type: 'error', content: error.message || String(error) });
    throw error;
  }
}

async function streamPlainText(connection, text) {
  let fullResponse = '';
  const tokens = String(text || '').split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    const chunk = `${token} `;
    fullResponse += chunk;
    sendSse(connection, { type: 'token', content: chunk });
    await sleep(18);
  }
  sendSse(connection, { type: 'done', content: fullResponse.trim() });
  return fullResponse.trim();
}

// ── SSE endpoint ──────────────────────────────────────────────────────────────

router.get('/stream', (req, res) => {
  const { conversationId } = req.query;
  if (!conversationId) return res.status(400).json({ error: 'conversationId required' });

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  connections.set(String(conversationId), res);

  req.on('close', () => {
    connections.delete(String(conversationId));
  });
});

// ── Main chat endpoint ────────────────────────────────────────────────────────

router.post('/', async (req, res, next) => {
  try {
    const { conversationId = randomUUID(), message = '', mediaIds = [] } = req.body || {};
    const key = String(conversationId);
    const connection = await waitForConnection(key);
    if (!connection) return res.status(409).json({ error: 'Open /api/chat/stream first' });

    // ── Persist user message & ensure conversation exists ─────────────────────
    const existingMessages = await getMessages(key);
    const isNewConversation = !existingMessages.length;
    await ensureConversation(key);
    await insertMessage({
      id: randomUUID(),
      conversation_id: key,
      role: 'user',
      content: message,
      media_ids: JSON.stringify(mediaIds),
      created_at: Date.now()
    });

    if (isNewConversation && message && message.trim()) {
      // Generate a meaningful title asynchronously — don't block the response
      generateConversationTitle(message).then((title) => {
        updateConversationTitle(key, title).catch((err) =>
          console.warn('[chat] Failed to update conversation title:', err.message)
        );
      }).catch((err) => {
        console.warn('[chat] Title generation failed:', err.message);
        // Fallback: set a truncated version of the message
        const fallback = message.trim().slice(0, 60) + (message.trim().length > 60 ? '…' : '');
        updateConversationTitle(key, fallback).catch(() => {});
      });
    }

    // ── RAG: retrieve relevant context ────────────────────────────────────────
    // Only retrieve if there's a text query to search against.
    let ragContext = '';
    if (message && message.trim()) {
      try {
        ragContext = await retrieveContext(message, {
          conversationId: key,
          topK: 6,
        });
      } catch (err) {
        // RAG retrieval failure is non-fatal — degrade gracefully
        console.warn('[RAG] Context retrieval failed:', err.message);
      }
    }

    // ── Conversation history ──────────────────────────────────────────────────
    const allMessages = await getMessages(key);
    const history = trimConversation(allMessages.map((entry) => ({
      role: entry.role,
      content: entry.content,
      mediaRefs: (() => {
        try { return JSON.parse(entry.media_ids || '[]'); } catch { return []; }
      })()
    })));

    // ── Generate response ─────────────────────────────────────────────────────
    let assistantResponse = '';

    if (!Array.isArray(mediaIds) || mediaIds.length === 0) {
      // Text-only: pass RAG context + history to Gemini
      const stream = await chatTextWithContext(message, history, ragContext);
      assistantResponse = await pipeStreamToConnection(stream, connection);

    } else {
      const mediaRecords = (await Promise.all(
        mediaIds.map((mediaId) => getMedia(mediaId))
      )).filter(Boolean);

      const allImages    = mediaRecords.length && mediaRecords.every((m) => m.mime_type?.startsWith('image/'));
      const allVideos    = mediaRecords.length && mediaRecords.every((m) => m.mime_type?.startsWith('video/'));
      const allAudio     = mediaRecords.length && mediaRecords.every((m) => m.mime_type?.startsWith('audio/'));
      const allDocuments = mediaRecords.length && mediaRecords.every((m) =>
        m.mime_type === 'application/pdf' ||
        m.mime_type?.includes('text/') ||
        m.mime_type?.includes('officedocument')
      );

      if (allImages && mediaRecords.length > 1) {
        const imagesArray = [];
        for (const media of mediaRecords) {
          const imgBuffer = await downloadFromStorage(media.file_path);
          const base64 = await resizeForLLM(imgBuffer);
          imagesArray.push({ base64, mimeType: media.mime_type });
        }
        const stream = await analyzeMultipleImages(imagesArray, message, ragContext);
        assistantResponse = await pipeStreamToConnection(stream, connection);

      } else if (allImages && mediaRecords.length === 1) {
        const media = mediaRecords[0];
        const imgBuffer = await downloadFromStorage(media.file_path);
        const base64 = await resizeForLLM(imgBuffer);
        const stream = await analyzeImage(base64, media.mime_type, message, history, ragContext);
        assistantResponse = await pipeStreamToConnection(stream, connection);

      } else if (allVideos && mediaRecords.length === 1) {
        const media = mediaRecords[0];
        // Download from Supabase and write to temp file — ffmpeg needs a local path
        const { default: fsp } = await import('fs/promises');
        const { default: path } = await import('path');
        const vidBuffer = await downloadFromStorage(media.file_path);
        const vidTmp = path.join(os.tmpdir(), `chat_video_${media.id}${path.extname(media.original_name || '.mp4')}`);
        await fsp.writeFile(vidTmp, vidBuffer);
        let framesArray = [];
        let metadata = {};
        try {
          metadata = await extractMetadata(vidTmp);
          const frameRecords = await extractFrames(vidTmp, media.id);
          for (const frame of frameRecords) {
            const base64 = await resizeForLLM(frame.filePath);
            framesArray.push({ base64, mimeType: 'image/jpeg', timestampSeconds: frame.timestamp });
          }
        } finally {
          await fsp.unlink(vidTmp).catch(() => {});
        }
        const stream = await analyzeVideoFrames(framesArray, metadata, message, history, ragContext);
        assistantResponse = await pipeStreamToConnection(stream, connection);

      } else if (allAudio && mediaRecords.length === 1) {
        const media = mediaRecords[0];
        // Download from Supabase and write to temp file — Groq Whisper needs a local path
        const { default: fsp2 } = await import('fs/promises');
        const { default: path2 } = await import('path');
        const audBuffer = await downloadFromStorage(media.file_path);
        const audTmp = path2.join(os.tmpdir(), `chat_audio_${media.id}${path2.extname(media.original_name || '.mp3')}`);
        await fsp2.writeFile(audTmp, audBuffer);
        let transcript;
        try {
          transcript = await transcribeAudio(audTmp, media.mime_type);
        } finally {
          await fsp2.unlink(audTmp).catch(() => {});
        }
        const transcriptContext = `The following is a transcript of an audio file the user uploaded:\n\n${transcript.text}`;
        const userQuery = message ? message : 'Please summarise and analyse this audio transcript.';
        const prompt = `${transcriptContext}\n\nUser question: ${userQuery}`;
        const stream = await chatTextWithContext(prompt, history, ragContext);
        assistantResponse = await pipeStreamToConnection(stream, connection);

      } else if (allDocuments && mediaRecords.length === 1) {
        const media = mediaRecords[0];
        // Download from Supabase — file_path is a public URL, not a local path
        const docBuffer = await downloadFromStorage(media.file_path);
        // For PDFs/docs, send raw base64 directly (no image resizing needed)
        const base64 = docBuffer.toString('base64');
        const stream = await analyzeDocument(base64, media.mime_type, message, ragContext);
        assistantResponse = await pipeStreamToConnection(stream, connection);

      } else {
        const mediaRefsText = mediaRecords.map((m) => m.original_name || m.id).join(', ');
        const prompt = [message, mediaRefsText ? `Media refs: ${mediaRefsText}` : ''].filter(Boolean).join('\n\n');
        const stream = await chatTextWithContext(prompt, history, ragContext);
        assistantResponse = await pipeStreamToConnection(stream, connection);
      }
    }

    // ── Persist assistant response ────────────────────────────────────────────
    await insertMessage({
      id: randomUUID(),
      conversation_id: key,
      role: 'assistant',
      content: assistantResponse,
      media_ids: '[]',
      created_at: Date.now()
    });

    connection.end();
    connections.delete(key);
    res.json({ conversationId: key, status: 'streaming' });
  } catch (error) {
    next(error);
  }
});

export default router;