import { useEffect, useState } from 'react';
import { deleteConversation, exportConversation, getConversation, listConversations, renameConversation, sendChatMessage } from '@/lib/api';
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

  useEffect(() => {
    if (conversationId) void loadConversation(conversationId);
  }, [conversationId]);

  async function refreshConversations() {
    const response = await listConversations();
    setConversations(response.conversations);
    setLoaded(true);
  }

  // Update the conversation list locally without hitting the DB.
  // Used after sending a message so we bump message_count and ensure
  // the conversation appears in the sidebar — no network round trip needed.
  function touchConversationLocally(id: string) {
    setConversations((cur) => {
      const existing = cur.find((c) => c.id === id);
      if (existing) {
        // Bump message_count by 2 (user + assistant)
        return cur.map((c) =>
          c.id === id ? { ...c, message_count: (c.message_count ?? 0) + 2 } : c
        );
      }
      // New conversation not yet in list — add it optimistically
      const newConv: Conversation = {
        id,
        title: 'New Chat',
        created_at: Date.now(),
        message_count: 2,
      };
      return [newConv, ...cur];
    });
  }

  async function loadConversation(id: string) {
    try {
      const response = await getConversation(id);
      const mappedMessages = response.messages.map(mapConversationMessage);
      setMessages(mappedMessages);

      if (Array.isArray(response.media) && response.media.length > 0) {
        setMediaLibrary(response.media as Media[]);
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
      (_fullContent) => {
        setMessages((cur) =>
          cur.map((m) =>
            m.id === assistantId
              ? { ...m, content: _fullContent, type: 'ai-text', isStreaming: false }
              : m
          )
        );
        // Update sidebar locally — no DB round trip
        touchConversationLocally(conversationId);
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
    // Must re-fetch here — we need server confirmation it's gone
    await refreshConversations();
  }

  async function renameCurrentConversation(id: string, title: string) {
    await renameConversation(id, title);
    // Update locally so the rename appears instantly, then sync in background
    setConversations((cur) =>
      cur.map((c) => (c.id === id ? { ...c, title } : c))
    );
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
    renameConversation: renameCurrentConversation,
    exportCurrentConversation,
    refreshConversations,
    loaded,
    streaming,
  };
}