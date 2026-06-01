import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

export let pool; // exported so rag.js can use it directly

// ── In-process TTL cache ──────────────────────────────────────────────────────
const cache = new Map();
const CACHE_TTL_MS = 30_000;

function cacheGet(key) {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) { cache.delete(key); return undefined; }
  return entry.value;
}

function cacheSet(key, value) {
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function cacheDelete(key) {
  cache.delete(key);
}

function cacheClearPrefix(prefix) {
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}

// ── Pool init ─────────────────────────────────────────────────────────────────

export async function initDatabase() {
  pool = new Pool({
    connectionString: process.env.DATABASE_URI,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
    min: 2,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
  });

  const warmupClients = await Promise.all([pool.connect(), pool.connect()]);

  try {
    await warmupClients[0].query(`
      CREATE TABLE IF NOT EXISTS media (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        message_id TEXT,
        original_name TEXT,
        file_path TEXT,
        thumb_path TEXT,
        mime_type TEXT,
        size INTEGER,
        metadata TEXT,
        created_at BIGINT
      );

      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        title TEXT,
        created_at BIGINT
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT,
        role TEXT,
        content TEXT,
        media_ids TEXT,
        created_at BIGINT
      );

      -- RAG: stores chunk count + index status per media file
      CREATE TABLE IF NOT EXISTS media_chunks (
        media_id TEXT PRIMARY KEY,
        chunk_count INTEGER NOT NULL DEFAULT 0,
        indexed_at BIGINT
      );

      -- RAG: stores full chunk text for display/debug (Pinecone only stores a preview)
      CREATE TABLE IF NOT EXISTS chunk_registry (
        id TEXT PRIMARY KEY,          -- same as Pinecone vector ID: <mediaId>_chunk_<n>
        media_id TEXT NOT NULL,
        conversation_id TEXT,
        chunk_index INTEGER NOT NULL,
        total_chunks INTEGER NOT NULL,
        text TEXT NOT NULL,
        created_at BIGINT
      );

      CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages (conversation_id);
      CREATE INDEX IF NOT EXISTS idx_media_id ON media (id);
      CREATE INDEX IF NOT EXISTS idx_chunk_registry_media_id ON chunk_registry (media_id);
      CREATE INDEX IF NOT EXISTS idx_chunk_registry_conversation ON chunk_registry (conversation_id);
    `);
  } finally {
    warmupClients.forEach((c) => c.release());
  }
}

// ── Media ─────────────────────────────────────────────────────────────────────

export async function insertMedia(record) {
  const { rows } = await pool.query(
    `INSERT INTO media (
      id, session_id, message_id, original_name, file_path,
      thumb_path, mime_type, size, metadata, created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *;`,
    [
      record.id, record.session_id, record.message_id ?? null,
      record.original_name, record.file_path, record.thumb_path,
      record.mime_type, record.size, record.metadata, record.created_at,
    ]
  );
  const row = rows[0];
  cacheSet(`media:${row.id}`, row);
  return row;
}

export async function updateMediaMessageId(mediaId, messageId) {
  await pool.query('UPDATE media SET message_id = $1 WHERE id = $2;', [messageId, mediaId]);
  cacheDelete(`media:${mediaId}`);
}

export async function getMedia(id) {
  const cached = cacheGet(`media:${id}`);
  if (cached) return cached;
  const { rows } = await pool.query('SELECT * FROM media WHERE id = $1;', [id]);
  const row = rows[0] || null;
  if (row) cacheSet(`media:${id}`, row);
  return row;
}

export async function getMediaByIds(ids) {
  if (!ids || ids.length === 0) return [];

  const results = [];
  const missing = [];

  for (const id of ids) {
    const cached = cacheGet(`media:${id}`);
    if (cached) results.push(cached);
    else missing.push(id);
  }

  if (missing.length > 0) {
    const placeholders = missing.map((_, i) => `$${i + 1}`).join(',');
    const { rows } = await pool.query(
      `SELECT * FROM media WHERE id IN (${placeholders});`,
      missing
    );
    for (const row of rows) {
      cacheSet(`media:${row.id}`, row);
      results.push(row);
    }
  }

  return results;
}

export async function listMedia() {
  const { rows } = await pool.query('SELECT * FROM media ORDER BY created_at DESC;');
  return rows;
}

export async function deleteMedia(id) {
  const { rowCount } = await pool.query('DELETE FROM media WHERE id = $1;', [id]);
  cacheDelete(`media:${id}`);
  return rowCount > 0;
}

export async function deleteMediaByPath(filePath) {
  const { rowCount } = await pool.query(
    'DELETE FROM media WHERE file_path = $1 OR thumb_path = $1;',
    [filePath]
  );
  return rowCount > 0;
}

// ── Chunk registry ────────────────────────────────────────────────────────────

export async function insertChunks(chunks) {
  if (!chunks.length) return;
  const values = chunks.map((c, i) =>
    `($${i * 7 + 1},$${i * 7 + 2},$${i * 7 + 3},$${i * 7 + 4},$${i * 7 + 5},$${i * 7 + 6},$${i * 7 + 7})`
  ).join(',');
  const params = chunks.flatMap((c) => [
    c.id, c.media_id, c.conversation_id, c.chunk_index,
    c.total_chunks, c.text, c.created_at
  ]);
  await pool.query(
    `INSERT INTO chunk_registry (id, media_id, conversation_id, chunk_index, total_chunks, text, created_at)
     VALUES ${values} ON CONFLICT (id) DO NOTHING;`,
    params
  );
}

export async function getChunksForMedia(mediaId) {
  const { rows } = await pool.query(
    'SELECT * FROM chunk_registry WHERE media_id = $1 ORDER BY chunk_index ASC;',
    [mediaId]
  );
  return rows;
}

export async function deleteChunksForMediaDb(mediaId) {
  await pool.query('DELETE FROM chunk_registry WHERE media_id = $1;', [mediaId]);
  await pool.query('DELETE FROM media_chunks WHERE media_id = $1;', [mediaId]);
}

// ── Messages ──────────────────────────────────────────────────────────────────

export async function insertMessage(msg) {
  await pool.query(
    `INSERT INTO messages (id, conversation_id, role, content, media_ids, created_at)
     VALUES ($1,$2,$3,$4,$5,$6);`,
    [msg.id, msg.conversation_id, msg.role, msg.content, msg.media_ids, msg.created_at]
  );
  cacheDelete('convList');
  cacheClearPrefix(`conv:${msg.conversation_id}`);
}

export async function getMessages(conversationId) {
  const { rows } = await pool.query(
    'SELECT * FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC;',
    [conversationId]
  );
  return rows;
}

// ── Conversations ─────────────────────────────────────────────────────────────

export async function insertConversation(conversation) {
  const { rows } = await pool.query(
    'INSERT INTO conversations (id, title, created_at) VALUES ($1,$2,$3) RETURNING *;',
    [conversation.id, conversation.title, conversation.created_at]
  );
  const row = rows[0];
  cacheSet(`conv:${row.id}`, row);
  cacheDelete('convList');
  return row;
}

export async function getConversation(id) {
  const cached = cacheGet(`conv:${id}`);
  if (cached) return cached;
  const { rows } = await pool.query('SELECT * FROM conversations WHERE id = $1;', [id]);
  const row = rows[0] || null;
  if (row) cacheSet(`conv:${id}`, row);
  return row;
}

export async function listConversations() {
  const cached = cacheGet('convList');
  if (cached) return cached;
  const { rows } = await pool.query(`
    SELECT c.*, COUNT(m.id)::int AS message_count
    FROM conversations c
    LEFT JOIN messages m ON m.conversation_id = c.id
    GROUP BY c.id
    ORDER BY c.created_at DESC;
  `);
  cacheSet('convList', rows);
  return rows;
}

export async function deleteConversation(id) {
  await pool.query('DELETE FROM messages WHERE conversation_id = $1;', [id]);
  const { rowCount } = await pool.query('DELETE FROM conversations WHERE id = $1;', [id]);
  cacheDelete(`conv:${id}`);
  cacheDelete('convList');
  return rowCount > 0;
}

export async function updateConversationTitle(id, title) {
  await pool.query('UPDATE conversations SET title = $1 WHERE id = $2;', [title, id]);
  cacheDelete(`conv:${id}`);
  cacheDelete('convList');
}

export async function ensureConversation(id, title = 'New Chat') {
  const existing = await getConversation(id);
  if (existing) return existing;
  return insertConversation({ id, title, created_at: Date.now() });
}
