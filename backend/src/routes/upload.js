/**
 * routes/upload.js
 *
 * Receives the validated buffer from uploadHandler middleware,
 * uploads it (and a thumbnail when applicable) to Supabase Storage,
 * saves the metadata record to Postgres, then asynchronously triggers
 * RAG indexing (text extraction → chunking → Pinecone upsert).
 */

import express from 'express';
import { randomUUID } from 'crypto';
import { uploadHandler } from '../middleware/upload.js';
import { generateThumbnail } from '../services/image-processor.js';
import { uploadToStorage } from '../services/supabase-storage.js';
import { generateVideoThumbnail } from '../services/video-processor.js';
import { insertMedia } from '../models/database.js';
import { indexMediaAsync } from '../services/rag-indexer.js';

const router = express.Router();

router.post('/', uploadHandler, async (req, res, next) => {
  try {
    const file = req.savedFile;   // { buffer, ext, originalName, mimeType, size }
    const { conversationId } = req.body || {};
    const id = randomUUID();

    // Build a dated storage path:  "2025-06-01/<uuid>.<ext>"
    const date = new Date().toISOString().slice(0, 10);
    const ext  = file.ext ? `.${file.ext}` : '';
    const storagePath = `${date}/${id}${ext}`;

    // Upload the original file to Supabase
    const fileUrl = await uploadToStorage(storagePath, file.buffer, file.mimeType);

    // Generate + upload thumbnail for images and videos
    let thumbUrl = null;
    if (file.mimeType.startsWith('image/')) {
      thumbUrl = await generateThumbnail(file.buffer, id);
    } else if (file.mimeType.startsWith('video/')) {
      try {
        thumbUrl = await generateVideoThumbnail(file.buffer, id, file.originalName);
      } catch (err) {
        console.warn('[upload] Video thumbnail generation failed:', err.message);
      }
    }

    const record = {
      id,
      session_id: null,
      message_id: null,
      original_name: file.originalName,
      file_path: fileUrl,
      thumb_path: thumbUrl,
      mime_type: file.mimeType,
      size: file.size,
      metadata: JSON.stringify({ storagePath }),
      created_at: Date.now(),
    };

    await insertMedia(record);

    // ── RAG indexing ──────────────────────────────────────────────────────────
    // Fire-and-forget: don't block the upload response.
    // The client can poll GET /api/upload/:id/index-status for progress.
    indexMediaAsync({
      mediaId: id,
      conversationId: conversationId || null,
      buffer: file.buffer,
      originalName: file.originalName,
      mimeType: file.mimeType,
      filePath: fileUrl,
    }).catch((err) => {
      console.error(`[RAG] Background indexing failed for ${id}:`, err.message);
    });

    res.json({
      mediaId:      id,
      thumbUrl:     thumbUrl ? `/api/media/${id}/thumb` : null,
      metadata:     { mime: file.mimeType, size: file.size },
      ragIndexing:  true, // tells client indexing is in progress
    });
  } catch (e) {
    next(e);
  }
});

/**
 * GET /api/upload/:id/index-status
 * Returns how many chunks were indexed for a given media file.
 * chunkCount = 0 means indexing is still in progress or not applicable.
 */
router.get('/:id/index-status', async (req, res, next) => {
  try {
    const { getChunkCount } = await import('../services/rag.js');
    const count = await getChunkCount(req.params.id);
    res.json({ mediaId: req.params.id, chunksIndexed: count, indexed: count > 0 });
  } catch (e) {
    next(e);
  }
});

export default router;