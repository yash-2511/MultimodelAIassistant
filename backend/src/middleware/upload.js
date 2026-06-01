/**
 * upload.js  (middleware)
 *
 * Validates the incoming multipart file, enforces size limits, and attaches
 * req.savedFile.  With Supabase Storage we no longer write anything to disk
 * here — we keep the raw Buffer in memory and let the route handler upload it.
 */

import multer from 'multer';
import { fileTypeFromBuffer } from 'file-type';

const MAX_IMAGE_MB = Number(process.env.MAX_IMAGE_SIZE_MB || 20);
const MAX_VIDEO_MB = Number(process.env.MAX_VIDEO_SIZE_MB || 100);
const MAX_AUDIO_MB = Number(process.env.MAX_AUDIO_SIZE_MB || 50);
const MAX_PDF_MB   = Number(process.env.MAX_PDF_SIZE_MB   || 50);

// Always use memory storage — Supabase receives the buffer directly.
const uploader = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: Math.max(MAX_IMAGE_MB, MAX_VIDEO_MB, MAX_AUDIO_MB, MAX_PDF_MB) * 1024 * 1024
  }
}).single('file');

export function uploadHandler(req, res, next) {
  uploader(req, res, async (err) => {
    if (err) return next(err);
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    try {
      const buffer = req.file.buffer;
      const mimeInfo = await fileTypeFromBuffer(buffer);

      // fileTypeFromBuffer returns null for plain-text files; fall back to
      // the browser-supplied Content-Type (safe here since we're not executing anything).
      const mime = mimeInfo?.mime || req.file.mimetype || 'application/octet-stream';
      const ext  = mimeInfo?.ext  || (req.file.originalname.includes('.') ? req.file.originalname.split('.').pop() : '');
      const size = buffer.length;

      // Per-type size enforcement
      if (mime.startsWith('image/') && size > MAX_IMAGE_MB * 1024 * 1024) {
        return res.status(400).json({ error: `Image exceeds ${MAX_IMAGE_MB} MB limit` });
      }
      if (mime.startsWith('video/') && size > MAX_VIDEO_MB * 1024 * 1024) {
        return res.status(400).json({ error: `Video exceeds ${MAX_VIDEO_MB} MB limit` });
      }
      if (mime.startsWith('audio/') && size > MAX_AUDIO_MB * 1024 * 1024) {
        return res.status(400).json({ error: `Audio exceeds ${MAX_AUDIO_MB} MB limit` });
      }
      if (mime === 'application/pdf' && size > MAX_PDF_MB * 1024 * 1024) {
        return res.status(400).json({ error: `PDF exceeds ${MAX_PDF_MB} MB limit` });
      }

      req.savedFile = {
        buffer,
        ext,
        originalName: req.file.originalname,
        mimeType: mime,
        size,
      };

      next();
    } catch (e) {
      next(e);
    }
  });
}
