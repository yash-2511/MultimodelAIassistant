import express from 'express';
import { getMedia, deleteMedia } from '../models/database.js';
import fs from 'fs/promises';
import path from 'path';

const router = express.Router();

// Returns media metadata as JSON (used by frontend to restore mediaLibrary after refresh)
router.get('/:id/info', async (req, res, next) => {
  try {
    const m = await getMedia(req.params.id);
    if (!m) return res.status(404).json({ error: 'not found' });
    res.json(m);
  } catch (e) { next(e); }
});

router.get('/:id', async (req, res, next) => {
  try {
    const m = await getMedia(req.params.id);
    if (!m) return res.status(404).json({ error: 'not found' });
    res.setHeader('Content-Type', m.mime_type || 'application/octet-stream');
    res.sendFile(path.resolve(m.file_path));
  } catch (e) { next(e); }
});

router.get('/:id/thumb', async (req, res, next) => {
  try {
    const m = await getMedia(req.params.id);
    if (!m || !m.thumb_path) return res.status(404).json({ error: 'thumbnail not found' });
    res.setHeader('Content-Type', 'image/jpeg');
    res.sendFile(path.resolve(m.thumb_path));
  } catch (e) { next(e); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const m = await getMedia(req.params.id);
    if (!m) return res.status(404).json({ error: 'not found' });
    try { await fs.unlink(m.file_path); } catch (e) {}
    if (m.thumb_path) try { await fs.unlink(m.thumb_path); } catch (e) {}
    await deleteMedia(m.id);
    res.json({ deleted: true });
  } catch (e) { next(e); }
});

export default router;