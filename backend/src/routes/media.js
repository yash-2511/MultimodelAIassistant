/**
 * routes/media.js
 *
 * GET /:id/info  – returns metadata JSON (no change)
 * GET /:id       – proxies the file from Supabase (redirect to public URL)
 * GET /:id/thumb – proxies the thumbnail from Supabase (redirect to public URL)
 * DELETE /:id    – deletes the DB record AND both Supabase objects
 */

import express from 'express';
import { getMedia, deleteMedia } from '../models/database.js';
import { deleteFromStorage, storagePathFromUrl } from '../services/supabase-storage.js';

const router = express.Router();

// Returns media metadata as JSON
router.get('/:id/info', async (req, res, next) => {
  try {
    const m = await getMedia(req.params.id);
    if (!m) return res.status(404).json({ error: 'not found' });
    res.json(m);
  } catch (e) { next(e); }
});

// Serve the file — redirect the browser/client to the Supabase public URL.
// Using a redirect avoids re-proxying large video/audio files through the server.
router.get('/:id', async (req, res, next) => {
  try {
    const m = await getMedia(req.params.id);
    if (!m) return res.status(404).json({ error: 'not found' });

    // file_path is now a full Supabase public URL
    if (m.file_path && m.file_path.startsWith('http')) {
      return res.redirect(302, m.file_path);
    }

    // Legacy fallback: local path (shouldn't happen with new uploads)
    const { default: path } = await import('path');
    res.setHeader('Content-Type', m.mime_type || 'application/octet-stream');
    res.sendFile(path.resolve(m.file_path));
  } catch (e) { next(e); }
});

// Serve the thumbnail — redirect to Supabase public URL
router.get('/:id/thumb', async (req, res, next) => {
  try {
    const m = await getMedia(req.params.id);
    if (!m || !m.thumb_path) return res.status(404).json({ error: 'thumbnail not found' });

    if (m.thumb_path.startsWith('http')) {
      return res.redirect(302, m.thumb_path);
    }

    // Legacy fallback
    const { default: path } = await import('path');
    res.setHeader('Content-Type', 'image/jpeg');
    res.sendFile(path.resolve(m.thumb_path));
  } catch (e) { next(e); }
});

// Delete — remove from Supabase Storage AND from the DB
router.delete('/:id', async (req, res, next) => {
  try {
    const m = await getMedia(req.params.id);
    if (!m) return res.status(404).json({ error: 'not found' });

    // Collect Supabase storage paths to delete
    const pathsToDelete = [];
    if (m.file_path) {
      const sp = storagePathFromUrl(m.file_path);
      if (sp) pathsToDelete.push(sp);
    }
    if (m.thumb_path) {
      const sp = storagePathFromUrl(m.thumb_path);
      if (sp) pathsToDelete.push(sp);
    }

    if (pathsToDelete.length > 0) {
      try {
        await deleteFromStorage(pathsToDelete);
      } catch (storageErr) {
        // Log but don't block — DB record should still be removed
        console.warn('[media] Supabase delete warning:', storageErr.message);
      }
    }

    await deleteMedia(m.id);
    res.json({ deleted: true });
  } catch (e) { next(e); }
});

export default router;
