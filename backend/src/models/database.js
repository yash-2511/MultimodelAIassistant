import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

let pool;

export async function initDatabase() {
  pool = new Pool({
    connectionString: process.env.DATABASE_URI,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
  });

  // Test the connection
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS media (
        id TEXT PRIMARY KEY,
        session_id TEXT,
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
    `);
  } finally {
    client.release();
  }
}

export async function insertMedia(record) {
  const { rows } = await pool.query(
    `INSERT INTO media (id, session_id, original_name, file_path, thumb_path, mime_type, size, metadata, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     RETURNING *;`,
    [record.id, record.session_id, record.original_name, record.file_path, record.thumb_path,
     record.mime_type, record.size, record.metadata, record.created_at]
  );
  return rows[0];
}

export async function getMedia(id) {
  const { rows } = await pool.query('SELECT * FROM media WHERE id = $1;', [id]);
  return rows[0] || null;
}

export async function listMedia() {
  const { rows } = await pool.query('SELECT * FROM media ORDER BY created_at DESC;');
  return rows;
}

export async function deleteMedia(id) {
  const { rowCount } = await pool.query('DELETE FROM media WHERE id = $1;', [id]);
  return rowCount > 0;
}

export async function deleteMediaByPath(filePath) {
  const { rowCount } = await pool.query(
    'DELETE FROM media WHERE file_path = $1 OR thumb_path = $1;',
    [filePath]
  );
  return rowCount > 0;
}

export async function insertMessage(msg) {
  await pool.query(
    `INSERT INTO messages (id, conversation_id, role, content, media_ids, created_at)
     VALUES ($1,$2,$3,$4,$5,$6);`,
    [msg.id, msg.conversation_id, msg.role, msg.content, msg.media_ids, msg.created_at]
  );
}

export async function getMessages(conversationId) {
  const { rows } = await pool.query(
    'SELECT * FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC;',
    [conversationId]
  );
  return rows;
}

export async function insertConversation(conversation) {
  const { rows } = await pool.query(
    'INSERT INTO conversations (id, title, created_at) VALUES ($1,$2,$3) RETURNING *;',
    [conversation.id, conversation.title, conversation.created_at]
  );
  return rows[0];
}

export async function getConversation(id) {
  const { rows } = await pool.query('SELECT * FROM conversations WHERE id = $1;', [id]);
  return rows[0] || null;
}

export async function listConversations() {
  const { rows } = await pool.query(`
    SELECT c.*, COUNT(m.id)::int AS message_count
    FROM conversations c
    LEFT JOIN messages m ON m.conversation_id = c.id
    GROUP BY c.id
    ORDER BY c.created_at DESC;
  `);
  return rows;
}

export async function deleteConversation(id) {
  await pool.query('DELETE FROM messages WHERE conversation_id = $1;', [id]);
  const { rowCount } = await pool.query('DELETE FROM conversations WHERE id = $1;', [id]);
  return rowCount > 0;
}

export async function updateConversationTitle(id, title) {
  await pool.query('UPDATE conversations SET title = $1 WHERE id = $2;', [title, id]);
}

export async function ensureConversation(id, title = 'New Chat') {
  const existing = await getConversation(id);
  if (existing) return existing;
  return insertConversation({ id, title, created_at: Date.now() });
}