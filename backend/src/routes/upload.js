import express from 'express';
import { uploadHandler } from '../middleware/upload.js';
import { generateThumbnail, resizeForLLM } from '../services/image-processor.js';
import { insertMedia } from '../models/database.js';
import path from 'path';
import fs from 'fs/promises';
import { randomUUID } from 'crypto';

const router = express.Router();

router.post('/', uploadHandler, async (req, res, next) => {
  try {
    const file = req.savedFile;
    const id = file.fileId || randomUUID();
    let thumbPath = null;

    if (file.mimeType.startsWith('image/')) {
      thumbPath = await generateThumbnail(file.path, id);
    }

    const record = {
      id,
      session_id: null,
      original_name: file.originalName,
      file_path: file.path,
      thumb_path: thumbPath,
      mime_type: file.mimeType,
      size: file.size,
      metadata: JSON.stringify({}),
      created_at: Date.now()
    };

    insertMedia(record);

    res.json({ mediaId: id, thumbUrl: thumbPath ? `/api/media/${id}/thumb` : null, metadata: { mime: file.mimeType, size: file.size } });
  } catch (e) {
    next(e);
  }
});

export default router;
