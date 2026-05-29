import { AnalysisResult, ChatStreamEvent, Conversation, Job, Media, UploadResponse } from '@/lib/types';

const BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

export function getApiBaseUrl() {
  return BASE;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(init?.headers || {}),
      ...(init?.body ? { 'Content-Type': 'application/json' } : {})
    }
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed for ${path}`);
  }

  return response.json() as Promise<T>;
}

export function uploadFile(file: File, onProgress?: (progress: number) => void): Promise<UploadResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${BASE}/api/upload`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(JSON.parse(xhr.responseText) as UploadResponse);
        return;
      }
      reject(new Error(xhr.responseText || 'Upload failed'));
    };

    xhr.onerror = () => reject(new Error('Upload failed'));

    const formData = new FormData();
    formData.append('file', file);
    xhr.send(formData);
  });
}

export function getHealth() {
  return requestJson<{ status: string; uptime: number; memoryUsage: Record<string, number> }>('/api/health');
}

export function listConversations() {
  return requestJson<{ conversations: Conversation[] }>('/api/conversations');
}

export function getConversation(conversationId: string) {
  return requestJson<{ conversation: Conversation; messages: any[] }>(`/api/conversations/${conversationId}`);
}

export function deleteConversation(conversationId: string) {
  return requestJson<{ deleted: boolean }>(`/api/conversations/${conversationId}`, { method: 'DELETE' });
}

export function exportConversation(conversationId: string, format: 'markdown' | 'pdf' = 'markdown') {
  return fetch(`${BASE}/api/conversations/export/${conversationId}?format=${format}`, { method: 'POST' }).then(async (response) => {
    if (!response.ok) throw new Error(await response.text());
    return format === 'pdf' ? response.blob() : response.text();
  });
}

export function getMedia(mediaId: string): Promise<Media> {
  // The /api/media/:id endpoint streams the file — we need a separate metadata endpoint.
  // We fetch the media record by making a HEAD-style approach: since the existing route
  // serves the file directly, we rely on the conversations/:id endpoint to populate media.
  // For fetching metadata we use the thumb endpoint's headers or a dedicated route.
  // Since the backend stores metadata in the DB, we add a /api/media/:id/info route.
  return requestJson<Media>(`/api/media/${mediaId}/info`);
}

export function deleteMedia(mediaId: string) {
  return requestJson<{ deleted: boolean }>(`/api/media/${mediaId}`, { method: 'DELETE' });
}

export function getMediaUrl(mediaId: string) {
  return `${BASE}/api/media/${mediaId}`;
}

export function getThumbUrl(mediaId: string) {
  return `${BASE}/api/media/${mediaId}/thumb`;
}

export function analyzeImage(mediaId: string, prompt: string) {
  return fetch(`${BASE}/api/analyze/image`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mediaId, prompt })
  });
}

export function analyzeVideo(mediaId: string, prompt = '') {
  return fetch(`${BASE}/api/analyze/video`, {
    method: 'POST',
    body: JSON.stringify({ mediaId, prompt })
  });
}

export function analyzeAudio(mediaId: string) {
  return requestJson<{ jobId: string }>('/api/analyze/audio', {
    method: 'POST',
    body: JSON.stringify({ mediaId })
  });
}

export function analyzeDocument(mediaId: string) {
  return fetch(`${BASE}/api/analyze/document`, {
    method: 'POST',
    body: JSON.stringify({ mediaId })
  });
}

export function compareMedia(mediaIds: string[], prompt: string) {
  return fetch(`${BASE}/api/compare`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify({ mediaIds, prompt })
  });
}

export function batchMedia(mediaIds: string[], query: string) {
  return requestJson<{ results: Array<{ mediaId: string; result?: unknown; error?: string }> }>('/api/batch', {
    method: 'POST',
    body: JSON.stringify({ mediaIds, query })
  });
}

export function getJob<T = unknown>(jobId: string) {
  return requestJson<Job<T>>(`/api/jobs/${jobId}`);
}

export function openChatStream(conversationId: string, onEvent: (event: ChatStreamEvent) => void) {
  const eventSource = new EventSource(`${BASE}/api/chat/stream?conversationId=${encodeURIComponent(conversationId)}`);

  let completed = false;

  eventSource.onmessage = (event) => {
    try {
      const parsed = JSON.parse(event.data) as ChatStreamEvent;
      if (parsed.type === 'done') completed = true;
      onEvent(parsed);
    } catch (error) {
      onEvent({ type: 'error', content: 'Invalid stream payload' });
    }
  };
  eventSource.onerror = () => {
    if (completed) {
      eventSource.close();
      return;
    }
    onEvent({ type: 'error', content: 'Streaming connection failed' });
    eventSource.close();
  };
  return eventSource;
}

export function sendChatMessage(conversationId: string, message: string, mediaIds: string[]) {
  return requestJson<{ conversationId: string; status: string }>('/api/chat', {
    method: 'POST',
    body: JSON.stringify({ conversationId, message, mediaIds })
  });
}