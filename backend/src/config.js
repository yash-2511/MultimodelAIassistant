import dotenv from 'dotenv';

dotenv.config();

function requireValue(name, message) {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(message);
  }
  return value.trim();
}

export const geminiApiKey = requireValue('GEMINI_API_KEY', 'GEMINI_API_KEY is not set in .env — please add your Gemini API key');
export const groqApiKey = requireValue('GROQ_API_KEY', 'GROQ_API_KEY is not set in .env — please add your Groq API key');
export const port = Number(process.env.PORT || 5000);
export const nodeEnv = process.env.NODE_ENV || 'development';
export const maxImageSizeMb = Number(process.env.MAX_IMAGE_SIZE_MB || 20);
export const maxVideoSizeMb = Number(process.env.MAX_VIDEO_SIZE_MB || 100);
export const maxAudioSizeMb = Number(process.env.MAX_AUDIO_SIZE_MB || 50);
export const fileCleanupHours = Number(process.env.FILE_CLEANUP_HOURS || 24);
export const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

// Pinecone — required for RAG vector storage
export const pineconeApiKey = requireValue('PINECONE_API_KEY', 'PINECONE_API_KEY is not set in .env — create a free index at https://app.pinecone.io');
export const pineconeIndexName = process.env.PINECONE_INDEX_NAME || 'media-rag';
