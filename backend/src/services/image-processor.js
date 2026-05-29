import sharp from 'sharp';
import path from 'path';
import fs from 'fs/promises';

const THUMB_MAX = 300;
const LLM_MAX = 800;

export async function generateThumbnail(filePath, id) {
  const outDir = path.join(process.cwd(), 'thumbnails');
  await fs.mkdir(outDir, { recursive: true });
  const outPath = path.join(outDir, `${id}_thumb.jpg`);

  // sequentialRead to reduce memory usage
  await sharp(filePath, { sequentialRead: true })
    .resize({ width: THUMB_MAX, height: THUMB_MAX, fit: 'inside' })
    .jpeg({ quality: 75 })
    .toFile(outPath);

  return outPath;
}

export async function resizeForLLM(filePath) {
  // resize to max 800px on the longer side and return base64
  const transformer = sharp(filePath, { sequentialRead: true }).resize({
    width: LLM_MAX,
    height: LLM_MAX,
    fit: 'inside'
  }).jpeg({ quality: 80 });

  const buffer = await transformer.toBuffer();
  return buffer.toString('base64');
}
