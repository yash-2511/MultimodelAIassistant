export type MessageRole = 'user' | 'assistant' | 'system';
export type MessageKind = 'user-text' | 'user-media' | 'ai-text' | 'ai-analysis' | 'loading';

export interface Message {
  id: string;
  conversationId: string;
  role: MessageRole;
  type: MessageKind;
  content: string;
  mediaIds: string[];
  mediaRefs?: string[];
  createdAt: string;
  isStreaming?: boolean;
}

export interface Media {
  id: string;
  original_name: string;
  file_path: string;
  thumb_path: string | null;
  mime_type: string;
  size: number;
  metadata: Record<string, unknown> | string | null;
  created_at: number;
}

export interface Conversation {
  id: string;
  title: string;
  created_at: number;
  message_count?: number;
}

export type JobStatus = 'pending' | 'processing' | 'done' | 'error';

export interface Job<T = unknown> {
  id: string;
  type: string;
  status: JobStatus;
  progress: number;
  result?: T | null;
  error?: string | null;
  createdAt?: number;
  updatedAt?: number;
}

export interface FrameDescription {
  fileName: string;
  filePath: string;
  timestamp: number;
  description?: string;
}

export interface AnalysisResult {
  summary?: string;
  actionItems?: string[];
  keyTopics?: string[];
  sentiment?: string;
  text?: string;
  tables?: Array<{ headers: string[]; rows: string[][] }>;
  layout?: Record<string, unknown>;
  frames?: FrameDescription[];
  descriptions?: Array<{ timestamp: number; description: string }>;
  metadata?: Record<string, unknown>;
}

export interface UploadResponse {
  mediaId: string;
  thumbUrl: string | null;
  metadata: {
    mime: string;
    size: number;
  };
}

export interface ChatStreamEvent {
  type: 'token' | 'done' | 'error';
  content?: string;
}
