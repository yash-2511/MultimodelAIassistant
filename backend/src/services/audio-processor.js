import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import { execFile } from 'child_process';
import Groq from 'groq-sdk';
import { groqApiKey } from '../config.js';
import { extractAudio } from './video-processor.js';

const groq = new Groq({ apiKey: groqApiKey });
const SUPPORTED_EXTENSIONS = new Set(['.mp3', '.wav', '.m4a', '.ogg', '.flac']);
const CHUNK_LIMIT_BYTES = 25 * 1024 * 1024;

function runCommand(command, args) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { windowsHide: true }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(`${stderr || error.message}`.trim()));
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

function getExtension(filePath) {
  return path.extname(filePath).toLowerCase();
}

function assertSupportedAudio(filePath, mimeType) {
  const extension = getExtension(filePath);
  const mime = String(mimeType || '').toLowerCase();
  const supportedByMime = ['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/x-m4a', 'audio/ogg', 'audio/flac'].some((value) => mime.includes(value));
  if (!SUPPORTED_EXTENSIONS.has(extension) && !supportedByMime) {
    throw new Error('Unsupported audio format. Supported formats are mp3, wav, m4a, ogg, and flac.');
  }
}

async function getDurationSeconds(filePath) {
  const { stdout } = await runCommand('ffprobe', [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    filePath
  ]);
  return Number(stdout.trim() || 0);
}

async function splitAudioIntoChunks(filePath, baseName) {
  const stats = await fsp.stat(filePath);
  const duration = await getDurationSeconds(filePath);
  const estimatedChunkSeconds = Math.max(30, Math.floor(duration * (CHUNK_LIMIT_BYTES / Math.max(stats.size, 1))));
  const tempDir = path.join(process.cwd(), 'tmp', 'audio-chunks', baseName);
  await fsp.mkdir(tempDir, { recursive: true });

  await runCommand('ffmpeg', [
    '-y',
    '-i', filePath,
    '-f', 'segment',
    '-segment_time', String(estimatedChunkSeconds),
    '-reset_timestamps', '1',
    '-c', 'copy',
    path.join(tempDir, 'chunk_%03d' + getExtension(filePath))
  ]);

  const files = (await fsp.readdir(tempDir)).filter((name) => SUPPORTED_EXTENSIONS.has(getExtension(name))).sort();
  return files.map((name) => path.join(tempDir, name));
}

async function transcribeChunk(chunkPath) {
  const stream = fs.createReadStream(chunkPath);
  const response = await groq.audio.transcriptions.create({
    file: stream,
    model: 'whisper-large-v3-turbo',
    response_format: 'verbose_json',
    timestamp_granularities: ['segment']
  });

  const segments = (response.segments || []).map((segment) => ({
    start: Number(segment.start || 0),
    end: Number(segment.end || 0),
    text: String(segment.text || '').trim()
  }));

  return {
    text: String(response.text || '').trim(),
    segments
  };
}

async function cleanupFiles(files) {
  for (const file of files) {
    await fsp.unlink(file).catch(() => {});
  }
}

async function cleanupDirectory(dirPath) {
  await fsp.rm(dirPath, { recursive: true, force: true }).catch(() => {});
}

export async function transcribeAudio(filePath, mimeType) {
  assertSupportedAudio(filePath, mimeType);
  const stats = await fsp.stat(filePath);
  const chunkPaths = stats.size > CHUNK_LIMIT_BYTES ? await splitAudioIntoChunks(filePath, path.basename(filePath, path.extname(filePath))) : [filePath];
  const tempChunkDirs = new Set();
  const combinedSegments = [];
  const combinedText = [];
  let elapsedOffset = 0;

  try {
    for (const chunkPath of chunkPaths) {
      const chunkResult = await transcribeChunk(chunkPath);
      combinedText.push(chunkResult.text);
      for (const segment of chunkResult.segments) {
        combinedSegments.push({
          start: Number((segment.start + elapsedOffset).toFixed(2)),
          end: Number((segment.end + elapsedOffset).toFixed(2)),
          text: segment.text
        });
      }

      const chunkDuration = chunkResult.segments.length
        ? chunkResult.segments[chunkResult.segments.length - 1].end
        : 0;
      elapsedOffset += chunkDuration;

      const chunkDir = path.dirname(chunkPath);
      if (chunkDir.includes(path.join('audio-chunks'))) {
        tempChunkDirs.add(chunkDir);
      }
    }

    return {
      text: combinedText.filter(Boolean).join(' ').trim(),
      segments: combinedSegments
    };
  } finally {
    if (chunkPaths.length > 1) {
      for (const chunkPath of chunkPaths) {
        await fsp.unlink(chunkPath).catch(() => {});
      }
      for (const dirPath of tempChunkDirs) {
        await cleanupDirectory(dirPath);
      }
    }
  }
}

function stripCodeFences(text) {
  return String(text || '')
    .replace(/^```json\s*/i, '')
    .replace(/^```/i, '')
    .replace(/```\s*$/i, '')
    .trim();
}

function formatConversationHistory(conversationHistory = []) {
  return conversationHistory.slice(-6).map((message) => `${message.role || 'user'}: ${String(message.content || '').trim()}`).filter(Boolean).join('\n');
}

export async function analyzeTranscript(transcriptText, conversationHistory = []) {
  const historyText = formatConversationHistory(conversationHistory);
  const prompt = [
    historyText ? `Conversation history:\n${historyText}` : '',
    `Analyze this transcript and return a JSON object with keys: summary (string), actionItems (array of strings), keyTopics (array of strings), sentiment (positive/neutral/negative). Transcript: ${String(transcriptText || '').trim()}`
  ].filter(Boolean).join('\n\n');

  const completion = await groq.chat.completions.create({
    model: 'llama-3.1-8b-instant',
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.2
  });

  const content = completion.choices?.[0]?.message?.content || '{}';

const cleaned = stripCodeFences(content);

// Extract only the first JSON object
const jsonMatch = cleaned.match(/\{[\s\S]*\}/);

if (!jsonMatch) {
  throw new Error('No valid JSON found in model response');
}

const parsed = JSON.parse(jsonMatch[0]);
  return {
    summary: String(parsed.summary || ''),
    actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems.map(String) : [],
    keyTopics: Array.isArray(parsed.keyTopics) ? parsed.keyTopics.map(String) : [],
    sentiment: ['positive', 'neutral', 'negative'].includes(parsed.sentiment) ? parsed.sentiment : 'neutral'
  };
}

export async function transcribeWithChunking(filePath, mimeType) {
  return transcribeAudio(filePath, mimeType);
}

export async function transcribe(filePath, mimeType) {
  return transcribeAudio(filePath, mimeType);
}

export async function extractTemporaryAudio(sourcePath, mediaId) {
  const tempDir = path.join(process.cwd(), 'tmp');
  await fsp.mkdir(tempDir, { recursive: true });
  const outputPath = path.join(tempDir, `${mediaId}.mp3`);
  await extractAudio(sourcePath, outputPath);
  return outputPath;
}
