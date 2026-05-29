import express from 'express';
import { randomUUID } from 'crypto';
import { analyzeImage, analyzeMultipleImages, analyzeVideoFrames, analyzeDocument, chatText } from '../services/vision.js';
import { transcribeAudio } from '../services/audio-processor.js';
import { ensureConversation, insertMessage, getMessages, getMedia, updateConversationTitle } from '../models/database.js';
import { trimConversation } from '../services/context-manager.js';
import { resizeForLLM } from '../services/image-processor.js';
import { extractMetadata, extractFrames } from '../services/video-processor.js';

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

router.post('/', async (req, res, next) => {
  try {
    const { conversationId = randomUUID(), message = '', mediaIds = [] } = req.body || {};
    const key = String(conversationId);
    const connection = await waitForConnection(key);
    if (!connection) return res.status(409).json({ error: 'Open /api/chat/stream first' });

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

    // Auto-rename conversation from first user message
    if (isNewConversation && message && message.trim()) {
      const title = message.trim().slice(0, 60) + (message.trim().length > 60 ? '…' : '');
      await updateConversationTitle(key, title);
    }

    const allMessages = await getMessages(key);
    const history = trimConversation(allMessages.map((entry) => ({
      role: entry.role,
      content: entry.content,
      mediaRefs: (() => {
        try { return JSON.parse(entry.media_ids || '[]'); } catch { return []; }
      })()
    })));

    let assistantResponse = '';

    if (!Array.isArray(mediaIds) || mediaIds.length === 0) {
      const stream = await chatText(message, history);
      assistantResponse = await pipeStreamToConnection(stream, connection);
    } else {
      const mediaRecords = (await Promise.all(mediaIds.map((mediaId) => getMedia(mediaId)))).filter(Boolean);
      const allImages = mediaRecords.length && mediaRecords.every((m) => m.mime_type?.startsWith('image/'));
      const allVideos = mediaRecords.length && mediaRecords.every((m) => m.mime_type?.startsWith('video/'));
      const allAudio = mediaRecords.length && mediaRecords.every((m) => m.mime_type?.startsWith('audio/'));
      const allDocuments = mediaRecords.length && mediaRecords.every((m) =>
        m.mime_type === 'application/pdf' ||
        m.mime_type?.includes('text/') ||
        m.mime_type?.includes('officedocument')
      );

      if (allImages && mediaRecords.length > 1) {
        const imagesArray = [];
        for (const media of mediaRecords) {
          const base64 = await resizeForLLM(media.file_path);
          imagesArray.push({ base64, mimeType: media.mime_type });
        }
        const stream = await analyzeMultipleImages(imagesArray, message);
        assistantResponse = await pipeStreamToConnection(stream, connection);

      } else if (allImages && mediaRecords.length === 1) {
        const media = mediaRecords[0];
        const base64 = await resizeForLLM(media.file_path);
        const stream = await analyzeImage(base64, media.mime_type, message, history);
        assistantResponse = await pipeStreamToConnection(stream, connection);

      } else if (allVideos && mediaRecords.length === 1) {
        const media = mediaRecords[0];
        const metadata = await extractMetadata(media.file_path);
        const frameRecords = await extractFrames(media.file_path, media.id);
        const framesArray = [];
        for (const frame of frameRecords) {
          const base64 = await resizeForLLM(frame.filePath);
          framesArray.push({ base64, mimeType: 'image/jpeg', timestampSeconds: frame.timestamp });
        }
        const stream = await analyzeVideoFrames(framesArray, metadata, message, history);
        assistantResponse = await pipeStreamToConnection(stream, connection);

      } else if (allAudio && mediaRecords.length === 1) {
        const media = mediaRecords[0];
        const transcript = await transcribeAudio(media.file_path, media.mime_type);
        const transcriptContext = `The following is a transcript of an audio file the user uploaded:\n\n${transcript.text}`;
        const userQuery = message ? message : 'Please summarise and analyse this audio transcript.';
        const prompt = `${transcriptContext}\n\nUser question: ${userQuery}`;
        const stream = await chatText(prompt, history);
        assistantResponse = await pipeStreamToConnection(stream, connection);

      } else if (allDocuments && mediaRecords.length === 1) {
        const media = mediaRecords[0];
        const base64 = await resizeForLLM(media.file_path);
        const stream = await analyzeDocument(base64, media.mime_type, message);
        assistantResponse = await pipeStreamToConnection(stream, connection);

      } else {
        const mediaRefsText = mediaRecords.map((m) => m.original_name || m.id).join(', ');
        const prompt = [message, mediaRefsText ? `Media refs: ${mediaRefsText}` : ''].filter(Boolean).join('\n\n');
        const stream = await chatText(prompt, history);
        assistantResponse = await pipeStreamToConnection(stream, connection);
      }
    }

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