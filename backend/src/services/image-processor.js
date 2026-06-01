/**
 * image-processor.js
 *
 * All sharp operations now accept either a local file path (legacy) or a
 * Buffer directly.  generateThumbnail uploads the result to Supabase Storage
 * and returns the public URL instead of a local disk path.
 */

import sharp from 'sharp';
import { uploadToStorage } from './supabase-storage.js';

const THUMB_MAX = 300;
const LLM_MAX = 800;

/**
 * Generate a thumbnail, upload it to Supabase Storage, and return the URL.
 *
 * @param {string|Buffer} source  – local file path OR raw Buffer
 * @param {string}        id      – media record ID (used as filename base)
 * @returns {Promise<string>}     – Supabase public URL of the thumbnail
 */
export async function generateThumbnail(source, id) {
  const thumbBuffer = await sharp(source, { sequentialRead: true })
    .resize({ width: THUMB_MAX, height: THUMB_MAX, fit: 'inside' })
    .jpeg({ quality: 75 })
    .toBuffer();

  const storagePath = `thumbnails/${id}_thumb.jpg`;
  const url = await uploadToStorage(storagePath, thumbBuffer, 'image/jpeg');
  return url;
}

/**
 * Resize an image for LLM consumption and return as base64.
 * Accepts a local path (used by legacy video-frame flow) or a Buffer/URL.
 *
 * When called with a Supabase URL, the caller should first download the
 * buffer via downloadFromStorage() and pass the buffer here.
 *
 * @param {string|Buffer} source  – local file path OR raw Buffer
 * @returns {Promise<string>}     – base64-encoded JPEG
 */
export async function resizeForLLM(source) {
  const buffer = await sharp(source, { sequentialRead: true })
    .resize({ width: LLM_MAX, height: LLM_MAX, fit: 'inside' })
    .jpeg({ quality: 80 })
    .toBuffer();

  return buffer.toString('base64');
}
