/**
 * cleanup.js
 *
 * Periodically removes old media records from Postgres AND from Supabase Storage.
 * Since files are no longer on local disk, cleanup is purely DB-driven:
 * records older than FILE_CLEANUP_HOURS are deleted from both the DB and Supabase.
 */

import { deleteMedia, listMedia } from '../models/database.js';
import { deleteFromStorage, storagePathFromUrl } from './supabase-storage.js';

const CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours

export async function runCleanup() {
  const hours = Number(process.env.FILE_CLEANUP_HOURS || 24);
  const cutoffTime = Date.now() - hours * 60 * 60 * 1000;

  const allMedia = await listMedia();
  const old = allMedia.filter((m) => m.created_at < cutoffTime);

  let deleted = 0;
  for (const media of old) {
    // Collect Supabase paths
    const pathsToDelete = [];
    if (media.file_path) {
      const sp = storagePathFromUrl(media.file_path);
      if (sp) pathsToDelete.push(sp);
    }
    if (media.thumb_path) {
      const sp = storagePathFromUrl(media.thumb_path);
      if (sp) pathsToDelete.push(sp);
    }

    if (pathsToDelete.length > 0) {
      try {
        await deleteFromStorage(pathsToDelete);
      } catch (e) {
        console.warn(`[cleanup] Supabase delete warning for ${media.id}:`, e.message);
      }
    }

    if (await deleteMedia(media.id)) {
      deleted += 1;
    }
  }

  const summary = { deleted, cutoffHours: hours };
  console.log('[cleanup] completed', summary);
  return summary;
}

export function startCleanupScheduler() {
  void runCleanup();
  const interval = setInterval(() => {
    void runCleanup();
  }, CLEANUP_INTERVAL_MS);
  return interval;
}
