import { execFile } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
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

export async function extractAudio(filePath, outputPath) {
  await runCommand('ffmpeg', ['-y', '-i', filePath, '-vn', '-acodec', 'libmp3lame', '-b:a', '128k', outputPath]);
  return outputPath;
}
