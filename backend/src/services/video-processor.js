import { execFile } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import sharp from 'sharp';

function runCommand(command, args) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { windowsHide: true }, (error, stdout, stderr) => {
      if (error) {
        const hint = command === 'ffmpeg' || command === 'ffprobe'
          ? 'FFmpeg processing failed. Please re-upload the media and try again.'
          : 'Command execution failed.';
        reject(new Error(`${stderr || error.message} ${hint}`.trim()));
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

function colorDiff(a, b) {
  return Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);
}

async function getDominantMean(imagePath) {
  const stats = await sharp(imagePath, { sequentialRead: true }).resize({ width: 160, fit: 'inside' }).stats();
  return {
    r: stats.channels[0]?.mean || 0,
    g: stats.channels[1]?.mean || 0,
    b: stats.channels[2]?.mean || 0
  };
}

async function markSceneChanges(frames, threshold = 42) {
  let previous = null;
  const marked = [];
  for (const frame of frames) {
    const current = await getDominantMean(frame.filePath);
    const sceneChange = previous ? colorDiff(current, previous) > threshold : true;
    marked.push({ ...frame, sceneChange });
    previous = current;
  }
  return marked;
}

async function hasBinary(binary) {
  try {
    await runCommand(binary, ['-version']);
    return true;
  } catch (error) {
    return false;
  }
}

export async function ensureFfmpeg() {
  const available = await hasBinary('ffmpeg');
  if (!available) {
    throw new Error('FFmpeg is required for video processing but was not found on PATH.');
  }
}

export async function extractMetadata(filePath) {
  await ensureFfmpeg();
  const { stdout } = await runCommand('ffprobe', [
    '-v', 'error',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    filePath
  ]);

  const parsed = JSON.parse(stdout);
  const videoStream = parsed.streams?.find((stream) => stream.codec_type === 'video');
  const audioStream = parsed.streams?.find((stream) => stream.codec_type === 'audio');
  const duration = Number(parsed.format?.duration || 0);
  const fps = videoStream?.r_frame_rate && videoStream.r_frame_rate.includes('/')
    ? (() => { const [a, b] = videoStream.r_frame_rate.split('/').map(Number); return b ? a / b : 0; })()
    : Number(videoStream?.r_frame_rate || 0);

  return {
    duration,
    resolution: videoStream ? { width: Number(videoStream.width || 0), height: Number(videoStream.height || 0) } : null,
    fps,
    codec: videoStream?.codec_name || null,
    fileSize: Number(parsed.format?.size || 0),
    audioTrack: Boolean(audioStream)
  };
}

export async function extractFrames(filePath, mediaId) {
  const metadata = await extractMetadata(filePath);
  const frameCount = Math.min(10, Math.max(1, Math.ceil(metadata.duration / 10) || 1));
  const fps = `fps=1/${frameCount}`;
  const outDir = path.join(process.cwd(), 'frames', mediaId);
  await fs.mkdir(outDir, { recursive: true });
  await runCommand('ffmpeg', ['-y', '-i', filePath, '-vf', `${fps},scale=640:-1`, path.join(outDir, 'frame_%02d.jpg')]);
  const files = (await fs.readdir(outDir)).filter((name) => name.endsWith('.jpg')).sort();
  const frames = files.map((file, index) => ({
    fileName: file,
    filePath: path.join(outDir, file),
    timestamp: Number(((metadata.duration / Math.max(files.length, 1)) * index).toFixed(2))
  })).slice(0, 10);
  return markSceneChanges(frames);
}


/**
 * Generate a thumbnail from a video buffer by:
 * 1. Writing the buffer to a temp file
 * 2. Extracting the first frame at 1s (or 0.5s if short) with ffmpeg
 * 3. Uploading it to Supabase Storage
 * 4. Returning the public URL
 */
export async function generateVideoThumbnail(buffer, mediaId, originalName = 'video.mp4') {
  const { uploadToStorage } = await import('./supabase-storage.js');
  const ext = path.extname(originalName) || '.mp4';
  const tmpInput  = path.join(os.tmpdir(), `vid_thumb_in_${mediaId}${ext}`);
  const tmpOutput = path.join(os.tmpdir(), `vid_thumb_out_${mediaId}.jpg`);

  await fs.writeFile(tmpInput, buffer);
  try {
    // Extract one frame at t=1s; fall back to t=0 for very short videos
    await runCommand('ffmpeg', [
      '-y', '-i', tmpInput,
      '-ss', '00:00:01',
      '-frames:v', '1',
      '-vf', 'scale=640:-1',
      tmpOutput,
    ]).catch(() =>
      // Fallback: seek to very start
      runCommand('ffmpeg', [
        '-y', '-i', tmpInput,
        '-frames:v', '1',
        '-vf', 'scale=640:-1',
        tmpOutput,
      ])
    );

    const thumbBuffer = await fs.readFile(tmpOutput);
    const storagePath = `thumbnails/${mediaId}_thumb.jpg`;
    const url = await uploadToStorage(storagePath, thumbBuffer, 'image/jpeg');
    return url;
  } finally {
    await fs.unlink(tmpInput).catch(() => {});
    await fs.unlink(tmpOutput).catch(() => {});
  }
}

export async function extractAudio(filePath, outputPath) {
  await runCommand('ffmpeg', ['-y', '-i', filePath, '-vn', '-acodec', 'libmp3lame', '-b:a', '128k', outputPath]);
  return outputPath;
}