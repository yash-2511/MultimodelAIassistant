/**
 * rag-indexer.js
 *
 * Background indexing orchestrator.
 * Called fire-and-forget from the upload route.
 *
 * Flow:
 *   1. Extract text from the uploaded media (via extractor.js)
 *   2. Chunk the text (recursive splitter, 512 tokens, 64 overlap)
 *   3. Generate embeddings (text-embedding-004)
 *   4. Upsert vectors to Pinecone
 *   5. Store full chunk text in Postgres chunk_registry
 *   6. Record chunk count in media_chunks
 */

import { extractTextFromMedia } from './extractor.js';
import { chunkText, embedTexts, upsertChunks, recordChunkCount } from './rag.js';
import { insertChunks } from '../models/database.js';

/**
 * Index a media file asynchronously.
 * Accepts the buffer directly so we don't re-download from Supabase for
 * images/PDFs/DOCX that were just uploaded (saves one round trip).
 * For audio/video, a temp file is needed anyway, so extractor handles that.
 */
export async function indexMediaAsync({ mediaId, conversationId, buffer, originalName, mimeType, filePath }) {
  console.log(`[RAG] Starting indexing for ${mediaId} (${mimeType})`);

  try {
    // Build a synthetic media record for the extractor
    const mediaRecord = {
      id: mediaId,
      file_path: filePath,
      mime_type: mimeType,
      original_name: originalName,
    };

    // For types where we already have the buffer in memory, pass it directly
    // to avoid a Supabase round-trip. The extractor handles the rest.
    let extractedText = '';

    if (mimeType === 'application/pdf') {
      const { extractPdfText } = await import('./extractor.js');
      extractedText = await extractPdfText(buffer);
    } else if (mimeType.includes('wordprocessingml') || mimeType.includes('msword') ||
               (originalName || '').toLowerCase().endsWith('.docx')) {
      const { extractDocxText } = await import('./extractor.js');
      extractedText = await extractDocxText(buffer);
    } else if (mimeType.startsWith('text/')) {
      const { extractPlainText } = await import('./extractor.js');
      extractedText = await extractPlainText(buffer);
    } else if (mimeType.startsWith('image/')) {
      const { extractImageText } = await import('./extractor.js');
      extractedText = await extractImageText(buffer, mimeType);
    } else {
      // Audio / video — extractor downloads from Supabase and handles temp files
      extractedText = await extractTextFromMedia(mediaRecord);
    }

    if (!extractedText || !extractedText.trim()) {
      console.log(`[RAG] No text extracted from ${mediaId}, skipping indexing.`);
      return;
    }

    console.log(`[RAG] Extracted ${extractedText.length} chars from ${mediaId}`);

    // Chunk
    const chunks = chunkText(extractedText);
    console.log(`[RAG] ${chunks.length} chunks created for ${mediaId}`);

    if (!chunks.length) return;

    // Embed
    const texts = chunks.map((c) => c.text);
    const embeddings = await embedTexts(texts);

    // Upsert to Pinecone
    await upsertChunks(mediaId, conversationId, chunks, embeddings, originalName, mimeType);

    // Store full chunk text in Postgres (for debugging/display)
    const now = Date.now();
    const chunkRows = chunks.map((c) => ({
      id: `${mediaId}_chunk_${c.chunkIndex}`,
      media_id: mediaId,
      conversation_id: conversationId || 'global',
      chunk_index: c.chunkIndex,
      total_chunks: c.totalChunks,
      text: c.text,
      created_at: now,
    }));
    await insertChunks(chunkRows);

    // Record count
    await recordChunkCount(mediaId, chunks.length);

    console.log(`[RAG] Successfully indexed ${chunks.length} chunks for ${mediaId}`);
  } catch (err) {
    console.error(`[RAG] Indexing error for ${mediaId}:`, err);
    throw err;
  }
}
