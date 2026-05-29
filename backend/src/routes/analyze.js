import express from 'express';
import { getMedia } from '../models/database.js';
import { resizeForLLM } from '../services/image-processor.js';
import { analyzeImage, analyzeDocument } from '../services/vision.js';

const router = express.Router();

function sendSse(res, payload) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

async function pipeStreamToSse(stream, res) {
  try {
    for await (const chunk of stream) {
      const text = typeof chunk?.text === 'function' ? chunk.text() : String(chunk?.text || '');
      if (text) {
        sendSse(res, { type: 'token', content: text });
      }
    }
    sendSse(res, { type: 'done' });
  } catch (error) {
    sendSse(res, { type: 'error', content: error.message || String(error) });
  } finally {
    res.end();
  }
}

function prepareStreamResponse(res) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
}

router.post('/image', async (req, res, next) => {
  try {
    const { mediaId, prompt = '', conversationHistory = [] } = req.body || {};
    if (!mediaId) return res.status(400).json({ error: 'mediaId required' });

    const media = getMedia(mediaId);
    if (!media) return res.status(404).json({ error: 'media not found' });
    if (!media.mime_type?.startsWith('image/')) return res.status(400).json({ error: 'Image media required' });

    prepareStreamResponse(res);
    const base64 = await resizeForLLM(media.file_path);
    const stream = await analyzeImage(base64, media.mime_type, prompt, conversationHistory);
    await pipeStreamToSse(stream, res);
  } catch (error) {
    next(error);
  }
});

router.post('/document', async (req, res, next) => {
  try {
    const { mediaId, prompt = '' } = req.body || {};
    if (!mediaId) return res.status(400).json({ error: 'mediaId required' });

    const media = getMedia(mediaId);
    if (!media) return res.status(404).json({ error: 'media not found' });

    prepareStreamResponse(res);
    const base64 = await resizeForLLM(media.file_path);
    const stream = await analyzeDocument(base64, media.mime_type, prompt);
    await pipeStreamToSse(stream, res);
  } catch (error) {
    next(error);
  }
});

export default router;
