/**
 * supabase-storage.js
 *
 * Thin wrapper around the Supabase Storage JS SDK.
 * Exposes upload, download, delete, and public-URL helpers.
 */

import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config();

let supabase;

function getClient() {
  if (!supabase) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_KEY;
    if (!url || !key) throw new Error('SUPABASE_URL and SUPABASE_SERVICE_KEY must be set');
    supabase = createClient(url, key);
  }
  return supabase;
}

const BUCKET = process.env.SUPABASE_BUCKET || 'media';

/**
 * Upload a buffer to Supabase Storage.
 * Returns the public URL of the uploaded file.
 */
export async function uploadToStorage(storagePath, buffer, mimeType) {
  const client = getClient();
  const { error } = await client.storage
    .from(BUCKET)
    .upload(storagePath, buffer, {
      contentType: mimeType,
      upsert: true,
    });

  if (error) throw new Error(`Supabase upload failed: ${error.message}`);

  const { data } = client.storage.from(BUCKET).getPublicUrl(storagePath);
  return data.publicUrl;
}

/**
 * Download a file from Supabase Storage.
 * Accepts either a full public URL or a storage path (relative to the bucket).
 * Returns a Buffer.
 */
export async function downloadFromStorage(urlOrPath) {
  const client = getClient();

  // Derive the storage path from a full public URL if needed
  let storagePath = urlOrPath;
  const publicUrlBase = `${process.env.SUPABASE_URL}/storage/v1/object/public/${BUCKET}/`;
  if (urlOrPath.startsWith('http')) {
    if (urlOrPath.startsWith(publicUrlBase)) {
      storagePath = urlOrPath.slice(publicUrlBase.length);
    } else {
      // Fallback: fetch directly via HTTP
      const response = await fetch(urlOrPath);
      if (!response.ok) throw new Error(`HTTP ${response.status} fetching ${urlOrPath}`);
      const arrayBuffer = await response.arrayBuffer();
      return Buffer.from(arrayBuffer);
    }
  }

  const { data, error } = await client.storage.from(BUCKET).download(storagePath);
  if (error) throw new Error(`Supabase download failed: ${error.message}`);

  const arrayBuffer = await data.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Delete one or more files from Supabase Storage.
 * Accepts a single string path/URL or an array of them.
 */
export async function deleteFromStorage(urlOrPathOrArray) {
  const client = getClient();
  const publicUrlBase = `${process.env.SUPABASE_URL}/storage/v1/object/public/${BUCKET}/`;

  const inputs = Array.isArray(urlOrPathOrArray) ? urlOrPathOrArray : [urlOrPathOrArray];

  const storagePaths = inputs.map((item) => {
    if (item.startsWith(publicUrlBase)) return item.slice(publicUrlBase.length);
    return item;
  });

  const { error } = await client.storage.from(BUCKET).remove(storagePaths);
  if (error) throw new Error(`Supabase delete failed: ${error.message}`);
}

/**
 * Get the public URL for a storage path.
 */
export function getPublicUrl(storagePath) {
  const client = getClient();
  const { data } = client.storage.from(BUCKET).getPublicUrl(storagePath);
  return data.publicUrl;
}

/**
 * Extract the storage path from a full Supabase public URL.
 * Returns null if the URL doesn't match this bucket.
 */
export function storagePathFromUrl(publicUrl) {
  if (!publicUrl || !publicUrl.startsWith('http')) return null;
  const base = `${process.env.SUPABASE_URL}/storage/v1/object/public/${process.env.SUPABASE_BUCKET || 'media'}/`;
  if (publicUrl.startsWith(base)) {
    return publicUrl.slice(base.length);
  }
  return null;
}