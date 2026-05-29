import fs from 'fs/promises';
import path from 'path';
import { deleteMedia, deleteMediaByPath, listMedia } from '../models/database.js';

const CLEANUP_INTERVAL_MS = 6 * 60 * 60 * 1000;

async function removeIfOld(filePath, cutoffTime) {
  try {
    const info = await fs.stat(filePath);
    if (info.mtimeMs < cutoffTime) {
      await fs.unlink(filePath);
      return true;
    }
  } catch (error) {
    return false;
  }
  return false;
}

async function cleanupFolder(folderPath, cutoffTime) {
  let deleted = 0;
  try {
    const entries = await fs.readdir(folderPath, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(folderPath, entry.name);
      if (entry.isDirectory()) {
        deleted += await cleanupFolder(fullPath, cutoffTime);
        const subEntries = await fs.readdir(fullPath).catch(() => []);
        if (!subEntries.length) {
          await fs.rmdir(fullPath).catch(() => {});
        }
      } else if (await removeIfOld(fullPath, cutoffTime)) {
        await deleteMediaByPath(fullPath);
        deleted += 1;
      }
    }
  } catch (error) {
    return deleted;
  }
  return deleted;
}

export async function runCleanup() {
  const hours = Number(process.env.FILE_CLEANUP_HOURS || 24);
  const cutoffTime = Date.now() - (hours * 60 * 60 * 1000);

  const roots = ['uploads', 'thumbnails', 'frames'].map((folder) => path.join(process.cwd(), folder));
  let deletedFiles = 0;
  for (const root of roots) {
    deletedFiles += await cleanupFolder(root, cutoffTime);
  }

  let orphanedRecords = 0;
  for (const media of await listMedia()) {
    const fileMissing = media.file_path ? !(await fs.stat(media.file_path).then(() => true).catch(() => false)) : true;
    const thumbMissing = media.thumb_path ? !(await fs.stat(media.thumb_path).then(() => true).catch(() => false)) : false;
    if (fileMissing || thumbMissing) {
      if (await deleteMedia(media.id)) {
        orphanedRecords += 1;
      }
    }
  }

  const summary = { deletedFiles, orphanedRecords, cutoffHours: hours };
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