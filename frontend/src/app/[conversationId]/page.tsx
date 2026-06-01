'use client';

import { useMemo, useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { ConversationSidebar } from '@/components/ConversationSidebar';
import { ChatWindow } from '@/components/ChatWindow';
import { MessageComposer } from '@/components/MessageComposer';
import { MediaLightbox } from '@/components/MediaLightbox';
import { useToast } from '@/context/ToastContext';
import { useChat } from '@/hooks/useChat';
import { deleteMedia as deleteMediaApi, getMedia, uploadFile } from '@/lib/api';
import { Media } from '@/lib/types';

export default function ConversationPage() {
  const params = useParams();
  const router = useRouter();
  const urlConversationId = params.conversationId as string;

  const [hasMessageBeenSent, setHasMessageBeenSent] = useState(false);
  const [lightboxMedia, setLightboxMedia] = useState<Media | null>(null);

  const chat = useChat(urlConversationId);
  const { showToast } = useToast();
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<Media[]>([]);

  const isExistingConversation = chat.messages.length > 0;

  useEffect(() => {
    if (isExistingConversation && !hasMessageBeenSent) {
      setHasMessageBeenSent(true);
    }
  }, [isExistingConversation]);

  const mediaLookup = useMemo(
    () => new Map(chat.mediaLibrary.map((item) => [item.id, item])),
    [chat.mediaLibrary]
  );

  const conversationMedia = useMemo(() => {
    const ids = new Set(chat.messages.flatMap((m) => m.mediaIds));
    return chat.mediaLibrary.filter((m) => ids.has(m.id));
  }, [chat.messages, chat.mediaLibrary]);

  async function uploadMediaFiles(
    files: File[],
    onProgress?: (name: string, pct: number) => void
  ) {
    const uploaded: Media[] = [];
    for (const file of files) {
      const response = await uploadFile(file, (pct) => onProgress?.(file.name, pct));
      const mediaRecord = await getMedia(response.mediaId);
      uploaded.push(mediaRecord);
      chat.addToMediaLibrary(mediaRecord);
      onProgress?.(file.name, 100);
    }
    return uploaded;
  }

  async function handleAttachFiles(
    files: File[],
    onProgress?: (name: string, pct: number) => void
  ) {
    try {
      const uploaded = await uploadMediaFiles(files, onProgress);
      if (uploaded.length) {
        setAttachments((cur) => [...cur, ...uploaded]);
        showToast(`${uploaded.length} file${uploaded.length > 1 ? 's' : ''} attached`, 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    }
  }

  async function handleSendMessage() {
    const mergedMediaIds = [
      ...chat.selectedMediaIds,
      ...attachments.map((f) => f.id),
    ];
    const textToSend = draft;
    setDraft('');
    setAttachments([]);

    if (!hasMessageBeenSent && !isExistingConversation) {
      setHasMessageBeenSent(true);
      router.replace(`/${urlConversationId}`);
    }

    try {
      await chat.sendMessage(textToSend, mergedMediaIds);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Send failed', 'error');
    }
  }

  async function handleDeleteMedia(mediaId: string) {
    try {
      await deleteMediaApi(mediaId);
      chat.removeFromMediaLibrary(mediaId);
      showToast('Media deleted', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  }

  async function handleRenameConversation(id: string, title: string) {
    try {
      await chat.renameConversation(id, title);
      showToast('Conversation renamed', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Rename failed', 'error');
    }
  }

  function handleNewChat() {
    router.push('/new');
  }

  const sidebar = (
    <ConversationSidebar
      conversations={chat.conversations}
      activeConversationId={urlConversationId}
      conversationMedia={conversationMedia}
      onSelectConversation={(id) => {
        if (!id) { handleNewChat(); return; }
        router.push(`/${id}`);
      }}
      onDeleteConversation={async (id) => {
        try {
          await chat.removeConversation(id);
          showToast('Conversation deleted', 'success');
          if (id === urlConversationId) handleNewChat();
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
        }
      }}
      onRenameConversation={handleRenameConversation}
      onDeleteMedia={handleDeleteMedia}
      onPreviewMedia={(m) => setLightboxMedia(m)}
    />
  );

  const topbar = (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={handleNewChat}
        className="inline-flex items-center gap-2 rounded-2xl border border-cyan-400/20 bg-cyan-500/10 px-4 py-2 text-sm font-semibold text-cyan-100 hover:bg-cyan-500/20 transition"
      >
        <PlusIcon />
        New Chat
      </button>

      <button
        type="button"
        onClick={async () => {
          const md = await chat.exportCurrentConversation('markdown');
          const blob = new Blob([String(md)], { type: 'text/markdown;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url; a.download = `${urlConversationId}.md`; a.click();
          URL.revokeObjectURL(url);
          showToast('Markdown export ready', 'success');
        }}
        className="rounded-2xl border border-cyan-400/20 bg-cyan-500/10 px-4 py-2 text-sm font-semibold text-cyan-100 hover:bg-cyan-500/20 transition"
      >
        Export MD
      </button>

      <button
        type="button"
        onClick={async () => {
          const blob = await chat.exportCurrentConversation('pdf');
          const url = URL.createObjectURL(blob as Blob);
          const a = document.createElement('a');
          a.href = url; a.download = `${urlConversationId}.pdf`; a.click();
          URL.revokeObjectURL(url);
          showToast('PDF export ready', 'success');
        }}
        className="rounded-2xl border border-emerald-400/20 bg-emerald-500/10 px-4 py-2 text-sm font-semibold text-emerald-100 hover:bg-emerald-500/20 transition"
      >
        Export PDF
      </button>
    </div>
  );

  return (
    <>
      <AppShell sidebar={sidebar} topbar={topbar}>
        <div className="flex h-full w-full min-h-0 flex-col bg-slate-950/40">
          <ChatWindow
            messages={chat.messages}
            mediaLookup={(id) => mediaLookup.get(id)}
          />
          <MessageComposer
            value={draft}
            onChange={setDraft}
            onSend={handleSendMessage}
            onStop={() => chat.streaming.stop()}
            isStreaming={chat.streaming.isStreaming}
            disabled={chat.isSending}
            attachments={attachments}
            onAttachFiles={handleAttachFiles}
            onRemoveAttachment={(id) =>
              setAttachments((cur) => cur.filter((f) => f.id !== id))
            }
          />
        </div>
      </AppShell>

      {/* Lightbox lives here at the page root, outside AppShell's overflow-hidden sidebar */}
      {lightboxMedia && (
        <MediaLightbox
          media={lightboxMedia}
          onClose={() => setLightboxMedia(null)}
        />
      )}
    </>
  );
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
    </svg>
  );
}