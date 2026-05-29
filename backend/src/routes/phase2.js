import express from 'express';
import fs from 'fs/promises';
import { getMedia } from '../models/database.js';
import { createJob, getJob, updateJob } from '../services/job-manager.js';
import { resizeForLLM } from '../services/image-processor.js';
import { extractMetadata, extractFrames } from '../services/video-processor.js';
import { analyzeImage, analyzeMultipleImages, analyzeVideoFrames } from '../services/vision.js';
import { analyzeTranscript, transcribeAudio } from '../services/audio-processor.js';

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

function isImageMedia(media) {
  return media?.mime_type?.startsWith('image/');
}

function isVideoMedia(media) {
  return media?.mime_type?.startsWith('video/');
}

function isAudioMedia(media) {
  return media?.mime_type?.startsWith('audio/');
}

function isDocumentMedia(media) {
  return media?.mime_type === 'application/pdf' || media?.mime_type?.includes('text/') || media?.mime_type?.includes('officedocument');
}

async function consumeStreamToText(stream) {
  let output = '';
  for await (const chunk of stream) {
    const text = typeof chunk?.text === 'function' ? chunk.text() : String(chunk?.text || '');
    output += text;
  }
  return output.trim();
}

router.get('/jobs/:jobId', (req, res) => {
  const job = getJob(req.params.jobId);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json(job);
});

router.post('/analyze/video', async (req, res, next) => {
  try {
    const { mediaId, prompt = '', conversationHistory = [] } = req.body || {};
    if (!mediaId) return res.status(400).json({ error: 'mediaId required' });

    const media = getMedia(mediaId);
    if (!media || !isVideoMedia(media)) return res.status(400).json({ error: 'Video media not found' });

    prepareStreamResponse(res);
    const metadata = await extractMetadata(media.file_path);
    const frameRecords = await extractFrames(media.file_path, mediaId);
    const framesArray = [];

    for (const frame of frameRecords) {
      const base64 = await resizeForLLM(frame.filePath);
      framesArray.push({
        base64,
        mimeType: 'image/jpeg',
        timestampSeconds: frame.timestamp
      });
    }

    const stream = await analyzeVideoFrames(framesArray, metadata, prompt, conversationHistory);
    await pipeStreamToSse(stream, res);
  } catch (error) {
    next(error);
  }
});

router.post('/analyze/audio', async (req, res, next) => {
  try {
    const { mediaId, conversationHistory = [] } = req.body || {};
    if (!mediaId) return res.status(400).json({ error: 'mediaId required' });

    const media = getMedia(mediaId);
    if (!media || !isAudioMedia(media)) return res.status(400).json({ error: 'Audio media not found' });

    const transcript = await transcribeAudio(media.file_path, media.mime_type);
    const analysis = await analyzeTranscript(transcript.text, conversationHistory);
    res.json({ transcript, segments: transcript.segments, analysis });
  } catch (error) {
    next(error);
  }
});

router.post('/compare', async (req, res, next) => {
  try {
    const { mediaIds = [], prompt = '' } = req.body || {};
    if (!Array.isArray(mediaIds) || mediaIds.length < 2 || mediaIds.length > 4) {
      return res.status(400).json({ error: 'mediaIds must contain 2 to 4 items' });
    }

    const imagesArray = [];
    for (const mediaId of mediaIds) {
      const media = getMedia(mediaId);
      if (!media || !isImageMedia(media)) {
        return res.status(400).json({ error: `Media ${mediaId} is not an image` });
      }

      const base64 = await resizeForLLM(media.file_path);
      imagesArray.push({ base64, mimeType: media.mime_type });
    }

    prepareStreamResponse(res);
    const stream = await analyzeMultipleImages(imagesArray, prompt);
    await pipeStreamToSse(stream, res);
  } catch (error) {
    next(error);
  }
});

router.post('/batch', async (req, res, next) => {
  try {
    const { mediaIds = [], query = '' } = req.body || {};
    if (!Array.isArray(mediaIds) || mediaIds.length > 10) {
      return res.status(400).json({ error: 'mediaIds must contain up to 10 items' });
    }

    const results = [];
    for (const mediaId of mediaIds) {
      const media = getMedia(mediaId);
      if (!media) {
        results.push({ mediaId, error: 'Media not found' });
        continue;
      }

      if (isImageMedia(media)) {
        const base64 = await resizeForLLM(media.file_path);
        const stream = await analyzeImage(base64, media.mime_type, query, []);
        results.push({ mediaId, result: await consumeStreamToText(stream) });
        continue;
      }

      if (isVideoMedia(media)) {
        const metadata = await extractMetadata(media.file_path);
        const frameRecords = await extractFrames(media.file_path, mediaId);
        const framesArray = [];
        for (const frame of frameRecords) {
          const base64 = await resizeForLLM(frame.filePath);
          framesArray.push({ base64, mimeType: 'image/jpeg', timestampSeconds: frame.timestamp });
        }
        const stream = await analyzeVideoFrames(framesArray, metadata, query, []);
        results.push({ mediaId, result: await consumeStreamToText(stream) });
        continue;
      }

      if (isAudioMedia(media)) {
        const transcript = await transcribeAudio(media.file_path, media.mime_type);
        const analysis = await analyzeTranscript(transcript.text, []);
        results.push({ mediaId, result: { transcript, analysis } });
        continue;
      }

      if (isDocumentMedia(media)) {
        const base64 = await resizeForLLM(media.file_path);
        const stream = await analyzeImage(base64, media.mime_type, query, []);
        results.push({ mediaId, result: await consumeStreamToText(stream) });
        continue;
      }

      results.push({ mediaId, error: `Unsupported media type ${media.mime_type}` });
    }

    res.json({ results });
  } catch (error) {
    next(error);
  }
});

export default router;
