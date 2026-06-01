/**
 * routes/rag.js
 *
 * Admin/debug endpoints for RAG operations.
 *
 * GET  /api/rag/status/:mediaId      — chunk count + indexed status
 * POST /api/rag/reindex/:mediaId     — re-trigger indexing for a media file
 * DELETE /api/rag/:mediaId           — remove vectors from Pinecone + chunk registry
 */

import express from 'express';
import { getMedia } from '../models/database.js';
import { getChunkCount, deleteChunksForMedia } from '../services/rag.js';
import { deleteChunksForMediaDb } from '../models/database.js';
import { indexMediaAsync } from '../services/rag-indexer.js';
import { downloadFromStorage } from '../services/supabase-storage.js';

const router = express.Router();

// GET /api/rag/status/:mediaId
router.get('/status/:mediaId', async (req, res, next) => {
  try {
    const { mediaId } = req.params;
    const chunkCount = await getChunkCount(mediaId);
    res.json({
      mediaId,
      chunksIndexed: chunkCount,
      indexed: chunkCount > 0,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/rag/reindex/:mediaId
router.post('/reindex/:mediaId', async (req, res, next) => {
  try {
    const { mediaId } = req.params;
    const { conversationId } = req.body || {};

    const media = await getMedia(mediaId);
    if (!media) return res.status(404).json({ error: 'Media not found' });

    // Delete existing vectors first
    await deleteChunksForMedia(mediaId);
    await deleteChunksForMediaDb(mediaId);

    // Download buffer and re-index
    const buffer = await downloadFromStorage(media.file_path);

    // Fire and forget
    indexMediaAsync({
      mediaId,
      conversationId: conversationId || null,
      buffer,
      originalName: media.original_name,
      mimeType: media.mime_type,
      filePath: media.file_path,
    }).catch((err) => {
      console.error(`[RAG] Reindex failed for ${mediaId}:`, err.message);
    });

    res.json({ mediaId, status: 'reindexing' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/rag/:mediaId
router.delete('/:mediaId', async (req, res, next) => {
  try {
    const { mediaId } = req.params;
    await deleteChunksForMedia(mediaId);
    await deleteChunksForMediaDb(mediaId);
    res.json({ mediaId, deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
