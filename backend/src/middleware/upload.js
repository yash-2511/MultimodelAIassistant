import multer from 'multer';
import path from 'path';
import { fileTypeFromBuffer, fileTypeFromFile } from 'file-type';
import fs from 'fs/promises';
import { randomUUID } from 'crypto';

const TWO_MB = 2 * 1024 * 1024;
const MAX_IMAGE_MB = Number(process.env.MAX_IMAGE_SIZE_MB || 20);
const MAX_VIDEO_MB = Number(process.env.MAX_VIDEO_SIZE_MB || 100);
const MAX_AUDIO_MB = Number(process.env.MAX_AUDIO_SIZE_MB || 50);

function diskStorageForDate(folderBase) {
  return multer.diskStorage({
    destination: async (req, file, cb) => {
      const date = new Date().toISOString().slice(0,10);
      const dir = path.join(folderBase, date);
      try { await fs.mkdir(dir, { recursive: true }); } catch (e) {}
      cb(null, dir);
    },
    filename: (req, file, cb) => {
      const id = randomUUID();
      const ext = path.extname(file.originalname) || '';
      cb(null, `${id}${ext}`);
    }
  });
}

export async function uploadHandler(req, res, next) {
  // decide storage by content-length header when available
  const contentLength = Number(req.headers['content-length'] || 0);
  const useMemory = contentLength > 0 ? contentLength < TWO_MB : false;

  const storage = useMemory ? multer.memoryStorage() : diskStorageForDate(path.join(process.cwd(), 'uploads'));
  const limits = { fileSize: Math.max(MAX_IMAGE_MB, MAX_VIDEO_MB, MAX_AUDIO_MB) * 1024 * 1024 };
  const uploader = multer({ storage, limits }).single('file');

  uploader(req, res, async (err) => {
    if (err) return next(err);
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

    try {
      let mimeInfo;
      if (req.file.buffer) {
        mimeInfo = await fileTypeFromBuffer(req.file.buffer);
      } else if (req.file.path) {
        mimeInfo = await fileTypeFromFile(req.file.path);
      }

      if (!mimeInfo) {
        return res.status(400).json({ error: 'File appears corrupt or unsupported. Please re-upload a valid file.' });
      }

      const mime = mimeInfo.mime;
      const size = req.file.size || (req.file.buffer && req.file.buffer.length) || 0;

      // per-type size enforcement
      if (mime.startsWith('image/') && size > MAX_IMAGE_MB * 1024 * 1024) {
        return res.status(400).json({ error: `Image exceeds ${MAX_IMAGE_MB}MB limit` });
      }
      if (mime.startsWith('video/') && size > MAX_VIDEO_MB * 1024 * 1024) {
        return res.status(400).json({ error: `Video exceeds ${MAX_VIDEO_MB}MB limit` });
      }
      if (mime.startsWith('audio/') && size > MAX_AUDIO_MB * 1024 * 1024) {
        return res.status(400).json({ error: `Audio exceeds ${MAX_AUDIO_MB}MB limit` });
      }

      // move memory buffer to disk if needed
      let savedPath = req.file.path;
      if (req.file.buffer && !savedPath) {
        const date = new Date().toISOString().slice(0,10);
        const dir = path.join(process.cwd(), 'uploads', date);
        await fs.mkdir(dir, { recursive: true });
        const id = randomUUID();
        const ext = mimeInfo.ext ? `.${mimeInfo.ext}` : '';
        savedPath = path.join(dir, `${id}${ext}`);
        await fs.writeFile(savedPath, req.file.buffer);
      }

      // attach file info to req
      req.savedFile = {
        fileId: path.basename(savedPath, path.extname(savedPath)),
        originalName: req.file.originalname,
        mimeType: mime,
        size,
        path: savedPath
      };

      next();
    } catch (e) {
      next(e);
    }
  });
}