import { useEffect, useState, useCallback } from 'react';
import { deleteConversation, exportConversation, getConversation, getMedia, listConversations, sendChatMessage } from '@/lib/api';
import { Conversation, Media, Message } from '@/lib/types';
import { useStreaming } from '@/hooks/useStreaming';

function createId() {
  return globalThis.crypto.randomUUID();
}

function mapConversationMessage(entry: any): Message {
  return {
    id: entry.id,
    conversationId: entry.conversation_id,
    role: entry.role,
    type: entry.role === 'assistant' ? 'ai-text' : 'user-text',
    content: entry.content || '',
    mediaIds: (() => {
      try { return JSON.parse(entry.media_ids || '[]'); } catch { return []; }
    })(),
    mediaRefs: entry.mediaRefs || [],
    createdAt: String(entry.created_at || Date.now()),
  };
}

export function useChat(conversationId: string) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [mediaLibrary, setMediaLibrary] = useState<Media[]>([]);
  const [selectedMediaIds, setSelectedMediaIds] = useState<string[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const streaming = useStreaming(conversationId);

  useEffect(() => { void refreshConversations(); }, []);

  // When conversation changes, load its messages AND fetch all referenced media records
  useEffect(() => {
    if (conversationId) {
      void loadConversation(conversationId);
    }
  }, [conversationId]);

  async function refreshConversations() {
    const response = await listConversations();
    setConversations(response.conversations);
    setLoaded(true);
  }

  async function loadConversation(id: string) {
    try {
      const response = await getConversation(id);
      const mappedMessages = response.messages.map(mapConversationMessage);
      setMessages(mappedMessages);

      // Collect all unique mediaIds referenced across all messages
      const allMediaIds = Array.from(
        new Set(mappedMessages.flatMap((m) => m.mediaIds))
      );

      if (allMediaIds.length > 0) {
        // Fetch each media record from the backend and populate mediaLibrary
        const mediaResults = await Promise.all(
          allMediaIds.map((mid) =>
            getMedia(mid).catch(() => null)
          )
        );
        const validMedia = mediaResults.filter((m): m is Media => m !== null);
        setMediaLibrary(validMedia);
      } else {
        setMediaLibrary([]);
      }
    } catch {
      setMessages([]);
      setMediaLibrary([]);
    }
  }

  function addToMediaLibrary(media: Media) {
    setMediaLibrary((cur) => [media, ...cur.filter((i) => i.id !== media.id)]);
  }

  function removeFromMediaLibrary(mediaId: string) {
    setMediaLibrary((cur) => cur.filter((i) => i.id !== mediaId));
  }

  function toggleMediaId(mediaId: string) {
    setSelectedMediaIds((cur) =>
      cur.includes(mediaId) ? cur.filter((id) => id !== mediaId) : [...cur, mediaId]
    );
  }

  async function sendMessage(text: string, mediaIds = selectedMediaIds) {
    const trimmed = text.trim();
    if (!trimmed && !mediaIds.length) return;

    setIsSending(true);

    const userMessage: Message = {
      id: createId(),
      conversationId,
      role: 'user',
      type: mediaIds.length ? 'user-media' : 'user-text',
      content: trimmed,
      mediaIds,
      createdAt: new Date().toISOString(),
    };

    const assistantId = createId();
    const loadingMessage: Message = {
      id: assistantId,
      conversationId,
      role: 'assistant',
      type: 'loading',
      content: '',
      mediaIds: [],
      createdAt: new Date().toISOString(),
      isStreaming: true,
    };

    setMessages((cur) => [...cur, userMessage, loadingMessage]);

    streaming.start(
      (token) => {
        setMessages((cur) =>
          cur.map((m) =>
            m.id === assistantId
              ? { ...m, content: m.content + token, type: 'loading' }
              : m
          )
        );
      },
      (fullContent) => {
        setMessages((cur) =>
          cur.map((m) =>
            m.id === assistantId
              ? { ...m, content: fullContent, type: 'ai-text', isStreaming: false }
              : m
          )
        );
        void refreshConversations();
      },
      (errMsg) => {
        setMessages((cur) =>
          cur.map((m) =>
            m.id === assistantId
              ? { ...m, content: errMsg, type: 'ai-text', isStreaming: false }
              : m
          )
        );
      }
    );

    try {
      await sendChatMessage(conversationId, trimmed, mediaIds);
      setSelectedMediaIds([]);
    } finally {
      setIsSending(false);
    }
  }

  async function removeConversation(id: string) {
    await deleteConversation(id);
    await refreshConversations();
  }

  async function exportCurrentConversation(format: 'markdown' | 'pdf' = 'markdown') {
    return exportConversation(conversationId, format);
  }

  return {
    conversationId,
    conversations,
    messages,
    mediaLibrary,
    addToMediaLibrary,
    removeFromMediaLibrary,
    selectedMediaIds,
    setSelectedMediaIds,
    toggleMediaId,
    sendMessage,
    isSending,
    removeConversation,
    exportCurrentConversation,
    refreshConversations,
    loaded,
    streaming,
  };
}