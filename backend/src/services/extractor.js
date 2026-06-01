/**
 * extractor.js
 *
 * Unified text extraction for all media types.
 * Each extractor returns a plain string of extracted text.
 *
 * Supported:
 *   - PDF        → pdf-parse  (fast, no subprocess)
 *   - DOCX/DOC   → mammoth    (preserves paragraph structure)
 *   - Plain text → direct read
 *   - Images     → Gemini Vision  (OCR + description)
 *   - Audio      → Groq Whisper   (already used in audio-processor.js)
 *   - Video      → frame sampling + Gemini Vision (re-uses existing flow)
 */

import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { geminiApiKey } from '../config.js';
import { transcribeAudio } from './audio-processor.js';
import { downloadFromStorage } from './supabase-storage.js';

const genAI = new GoogleGenerativeAI(geminiApiKey);

// ─── PDF ──────────────────────────────────────────────────────────────────────

/**
 * Extract text from a PDF buffer using pdf-parse.
 * Falls back gracefully if extraction yields nothing (scanned PDF).
 */
export async function extractPdfText(bufferOrPath) {
  try {
    // Dynamic import — pdf-parse is optional dep, only loaded when needed
    const pdfParse = (await import('pdf-parse/lib/pdf-parse.js')).default;
    const buffer = Buffer.isBuffer(bufferOrPath)
      ? bufferOrPath
      : await fs.readFile(bufferOrPath);
    const data = await pdfParse(buffer);
    return (data.text || '').trim();
  } catch (err) {
    console.warn('[extractor] pdf-parse failed, returning empty:', err.message);
    return '';
  }
}

// ─── DOCX ─────────────────────────────────────────────────────────────────────

/**
 * Extract text from DOCX using mammoth.
 * Preserves paragraph breaks, strips complex formatting.
 */
export async function extractDocxText(bufferOrPath) {
  try {
    const mammoth = (await import('mammoth')).default;
    const input = Buffer.isBuffer(bufferOrPath)
      ? { buffer: bufferOrPath }
      : { path: bufferOrPath };
    const result = await mammoth.extractRawText(input);
    return (result.value || '').trim();
  } catch (err) {
    console.warn('[extractor] mammoth failed:', err.message);
    return '';
  }
}

// ─── Plain text ───────────────────────────────────────────────────────────────

export async function extractPlainText(bufferOrPath) {
  if (Buffer.isBuffer(bufferOrPath)) return bufferOrPath.toString('utf8').trim();
  const content = await fs.readFile(bufferOrPath, 'utf8');
  return content.trim();
}

// ─── Image (OCR + description via Gemini Vision) ──────────────────────────────

/**
 * Extract text and a description from an image using Gemini Vision.
 * Returns concatenated OCR text + description for richer semantic search.
 */
export async function extractImageText(buffer, mimeType = 'image/jpeg') {
  try {
    const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });
    const base64 = buffer.toString('base64');
    const result = await model.generateContent({
      contents: [{
        role: 'user',
        parts: [
          { inlineData: { data: base64, mimeType } },
          {
            text: `Extract ALL text visible in this image (OCR). 
Then provide a concise description of the image content.
Format your response as:
TEXT: <extracted text, or "none" if no text>
DESCRIPTION: <image description>`
          }
        ]
      }]
    });
    return result.response.text().trim();
  } catch (err) {
    console.warn('[extractor] Gemini image extraction failed:', err.message);
    return '';
  }
}

// ─── Audio ────────────────────────────────────────────────────────────────────

/**
 * Extract transcript from audio using Groq Whisper.
 * Re-uses the existing audio-processor service.
 */
export async function extractAudioText(filePath, mimeType) {
  try {
    const transcript = await transcribeAudio(filePath, mimeType);
    return (transcript.text || '').trim();
  } catch (err) {
    console.warn('[extractor] audio transcription failed:', err.message);
    return '';
  }
}

// ─── Video (key frame descriptions via Gemini) ────────────────────────────────

/**
 * Extract text from video by sampling frames and describing them via Gemini.
 * Returns a structured transcript with timestamps.
 */
export async function extractVideoText(filePath, mediaId) {
  try {
    const { extractFrames, extractMetadata } = await import('./video-processor.js');
    const { resizeForLLM } = await import('./image-processor.js');

    const [metadata, frameRecords] = await Promise.all([
      extractMetadata(filePath),
      extractFrames(filePath, mediaId),
    ]);

    const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

    const parts = [
      { text: `Video metadata: ${JSON.stringify(metadata)}\n\nDescribe what happens in this video across these frames:` }
    ];

    for (const frame of frameRecords.slice(0, 8)) { // max 8 frames for token budget
      const base64 = await resizeForLLM(frame.filePath);
      parts.push({ text: `\n[t=${frame.timestamp}s]` });
      parts.push({ inlineData: { data: base64, mimeType: 'image/jpeg' } });
    }

    parts.push({ text: '\nProvide a detailed description of the video content, including any visible text.' });

    const result = await model.generateContent({ contents: [{ role: 'user', parts }] });
    return result.response.text().trim();
  } catch (err) {
    console.warn('[extractor] video extraction failed:', err.message);
    return '';
  }
}

// ─── Unified dispatcher ───────────────────────────────────────────────────────

/**
 * Extract text from any media type.
 * Downloads from Supabase Storage URL if needed.
 *
 * @param {object} media  – DB media record { id, file_path, mime_type, original_name }
 * @returns {Promise<string>}  extracted text
 */
export async function extractTextFromMedia(media) {
  const { id, file_path, mime_type, original_name } = media;
  const mime = (mime_type || '').toLowerCase();

  // Download buffer from Supabase Storage
  let buffer;
  try {
    buffer = await downloadFromStorage(file_path);
  } catch (err) {
    console.warn(`[extractor] Failed to download ${file_path}:`, err.message);
    return '';
  }

  // Dispatch by MIME type
  if (mime === 'application/pdf') {
    return extractPdfText(buffer);
  }

  if (mime.includes('wordprocessingml') || mime.includes('msword') ||
      (original_name || '').toLowerCase().endsWith('.docx')) {
    return extractDocxText(buffer);
  }

  if (mime.startsWith('text/')) {
    return extractPlainText(buffer);
  }

  if (mime.startsWith('image/')) {
    return extractImageText(buffer, mime_type);
  }

  if (mime.startsWith('audio/')) {
    // Audio needs a local file path for ffmpeg — write temp file
    const tmpPath = path.join(os.tmpdir(), `rag_audio_${id}${path.extname(original_name || '.mp3')}`);
    await fs.writeFile(tmpPath, buffer);
    try {
      return await extractAudioText(tmpPath, mime_type);
    } finally {
      await fs.unlink(tmpPath).catch(() => {});
    }
  }

  if (mime.startsWith('video/')) {
    // Video also needs local path
    const tmpPath = path.join(os.tmpdir(), `rag_video_${id}${path.extname(original_name || '.mp4')}`);
    await fs.writeFile(tmpPath, buffer);
    try {
      return await extractVideoText(tmpPath, id);
    } finally {
      await fs.unlink(tmpPath).catch(() => {});
    }
  }

  console.warn(`[extractor] Unsupported mime type for RAG: ${mime}`);
  return '';
}