/**
 * rag.js — Core RAG pipeline
 *
 * Uses gemini-embedding-2 (3072 dims) via the /v1beta/ REST endpoint directly.
 * The SDK is NOT used for embeddings — it routes to wrong endpoints.
 *
 * Pinecone index MUST be created with dimension = 3072 and metric = cosine.
 */

import { Pinecone } from '@pinecone-database/pinecone';
import { geminiApiKey } from '../config.js';
import { pool } from '../models/database.js';

// ─── Embedding config ─────────────────────────────────────────────────────────
// gemini-embedding-2: stable, 3072 dims, best quality available on this API key.
// gemini-embedding-001 is the fallback (768 dims) — change BOTH model + dims if switching.
const EMBEDDING_MODEL      = 'gemini-embedding-2';
const EMBEDDING_DIMENSIONS = 3072;
const GEMINI_EMBED_URL     = `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent`;

function getPineconeIndex() {
  if (!process.env.PINECONE_API_KEY) throw new Error('PINECONE_API_KEY is not set');
  const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
  return pinecone.index(process.env.PINECONE_INDEX_NAME || 'media-rag');
}

// ─── Chunking ─────────────────────────────────────────────────────────────────

const CHUNK_SIZE_CHARS    = 512 * 4;   // 512 tokens × 4 chars/token = 2048 chars
const CHUNK_OVERLAP_CHARS = 64  * 4;   // 64 tokens overlap = 256 chars

function recursiveSplit(text, separators = ['\n\n', '\n', '. ', ' ', '']) {
  if (text.length <= CHUNK_SIZE_CHARS) return [text];
  const [sep, ...rest] = separators;
  if (sep === undefined) {
    const chunks = [];
    for (let i = 0; i < text.length; i += CHUNK_SIZE_CHARS - CHUNK_OVERLAP_CHARS) {
      chunks.push(text.slice(i, i + CHUNK_SIZE_CHARS));
    }
    return chunks;
  }
  const parts = text.split(sep);
  const chunks = [];
  let current = '';
  for (const part of parts) {
    const candidate = current ? current + sep + part : part;
    if (candidate.length <= CHUNK_SIZE_CHARS) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      if (part.length > CHUNK_SIZE_CHARS) {
        chunks.push(...recursiveSplit(part, rest));
        current = '';
      } else {
        current = part;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function chunkText(rawText) {
  const cleaned = (rawText || '').replace(/\r\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
  if (!cleaned) return [];
  const rawChunks = recursiveSplit(cleaned);
  const overlapped = [];
  for (let i = 0; i < rawChunks.length; i++) {
    if (i === 0) {
      overlapped.push(rawChunks[i]);
    } else {
      const overlap = rawChunks[i - 1].slice(-CHUNK_OVERLAP_CHARS);
      overlapped.push(overlap + rawChunks[i]);
    }
  }
  return overlapped.map((text, idx) => ({
    text: text.trim(),
    chunkIndex: idx,
    totalChunks: overlapped.length,
  }));
}

// ─── Embeddings ───────────────────────────────────────────────────────────────

/**
 * Embed a single text string.
 * taskType: 'RETRIEVAL_DOCUMENT' when indexing, 'RETRIEVAL_QUERY' when searching.
 */
async function embedSingle(text, taskType = 'RETRIEVAL_DOCUMENT') {
  // Direct REST call to /v1/ — the SDK <= 0.24 routes to /v1beta/ which
  // returns 404 for text-embedding-004. /v1/ is stable and works correctly.
  const response = await fetch(`${GEMINI_EMBED_URL}?key=${geminiApiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: `models/${EMBEDDING_MODEL}`,
      content: { role: 'user', parts: [{ text: String(text) }] },
      taskType,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => response.statusText);
    throw new Error(`[Embedding] REST API error ${response.status}: ${errText}`);
  }

  const data = await response.json();
  return data.embedding.values;
}

/**
 * Embed an array of texts in parallel batches of 10.
 * Avoids batchEmbedContents (unstable across SDK versions).
 */
export async function embedTexts(texts) {
  const PARALLEL = 10;
  const all = [];
  for (let i = 0; i < texts.length; i += PARALLEL) {
    const batch = texts.slice(i, i + PARALLEL);
    const results = await Promise.all(batch.map((t) => embedSingle(t, 'RETRIEVAL_DOCUMENT')));
    all.push(...results);
  }
  return all;
}

/** Embed a query string for retrieval. */
export async function embedQuery(queryText) {
  return embedSingle(queryText, 'RETRIEVAL_QUERY');
}

// ─── Pinecone upsert / query ──────────────────────────────────────────────────

export async function upsertChunks(mediaId, conversationId, chunks, embeddings, originalName, mimeType) {
  const index = getPineconeIndex();
  const vectors = chunks.map((chunk, i) => ({
    id: `${mediaId}_chunk_${chunk.chunkIndex}`,
    values: embeddings[i],
    metadata: {
      mediaId,
      conversationId: conversationId || 'global',
      text: chunk.text.slice(0, 1000),
      chunkIndex: chunk.chunkIndex,
      totalChunks: chunk.totalChunks,
      originalName: originalName || '',
      mimeType: mimeType || '',
      createdAt: Date.now(),
    },
  }));
  // Upsert in batches of 100 (Pinecone limit)
  for (let i = 0; i < vectors.length; i += 100) {
    await index.upsert(vectors.slice(i, i + 100));
  }
}

export async function queryChunks(queryEmbedding, { topK = 6, conversationId, mediaId } = {}) {
  const index = getPineconeIndex();
  const filter = {};
  if (conversationId) filter.conversationId = { $in: [conversationId, 'global'] };
  if (mediaId) filter.mediaId = { $eq: mediaId };
  const response = await index.query({
    vector: queryEmbedding,
    topK,
    includeMetadata: true,
    ...(Object.keys(filter).length ? { filter } : {}),
  });
  return response.matches || [];
}

export async function deleteChunksForMedia(mediaId) {
  const index = getPineconeIndex();
  await index.deleteMany({ mediaId: { $eq: mediaId } });
}

// ─── Postgres chunk count registry ───────────────────────────────────────────

export async function recordChunkCount(mediaId, chunkCount) {
  await pool.query(
    `INSERT INTO media_chunks (media_id, chunk_count, indexed_at)
     VALUES ($1, $2, $3)
     ON CONFLICT (media_id) DO UPDATE SET chunk_count = $2, indexed_at = $3;`,
    [mediaId, chunkCount, Date.now()]
  );
}

export async function getChunkCount(mediaId) {
  const { rows } = await pool.query(
    'SELECT chunk_count FROM media_chunks WHERE media_id = $1;',
    [mediaId]
  );
  return rows[0]?.chunk_count ?? 0;
}

// ─── Convenience: index extracted text ───────────────────────────────────────

export async function indexMediaText({ mediaId, conversationId, extractedText, originalName, mimeType }) {
  if (!extractedText?.trim()) return { chunksIndexed: 0 };
  const chunks = chunkText(extractedText);
  if (!chunks.length) return { chunksIndexed: 0 };
  const embeddings = await embedTexts(chunks.map((c) => c.text));
  await upsertChunks(mediaId, conversationId, chunks, embeddings, originalName, mimeType);
  await recordChunkCount(mediaId, chunks.length);
  return { chunksIndexed: chunks.length };
}

// ─── Context retrieval for chat ───────────────────────────────────────────────

/**
 * Retrieve top-k relevant chunks for a query, re-ranked with a recency bonus.
 * Returns a formatted string ready to inject into the system prompt.
 */
export async function retrieveContext(userQuery, { conversationId, topK = 6 } = {}) {
  const queryEmbedding = await embedQuery(userQuery);
  const matches = await queryChunks(queryEmbedding, { conversationId, topK });
  if (!matches.length) return '';

  const now = Date.now();
  const reranked = matches
    .map((m) => {
      const ageDays = (now - (m.metadata?.createdAt || now)) / 86_400_000;
      const recencyBonus = ageDays < 7 ? 0.10 : ageDays < 30 ? 0.05 : 0;
      return { ...m, adjustedScore: m.score * (1 + recencyBonus) };
    })
    .sort((a, b) => b.adjustedScore - a.adjustedScore);

  return reranked
    .map((m, i) => `[Source ${i + 1}: ${m.metadata?.originalName || 'file'}]\n${m.metadata?.text || ''}`)
    .join('\n\n---\n\n');
}