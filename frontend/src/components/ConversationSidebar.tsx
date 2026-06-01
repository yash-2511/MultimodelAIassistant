'use client';

import { useState, useRef, useEffect } from 'react';
import { Conversation, Media } from '@/lib/types';

interface ConversationSidebarProps {
  conversations: Conversation[];
  activeConversationId: string;
  onSelectConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onRenameConversation?: (id: string, title: string) => Promise<void>;
  conversationMedia?: Media[];
  onDeleteMedia?: (mediaId: string) => void;
  onPreviewMedia?: (media: Media) => void;
}

function mediaTypeLabel(mimeType: string): { label: string; color: string } {
  if (mimeType.startsWith('image/')) return { label: 'IMG', color: 'text-violet-400' };
  if (mimeType.startsWith('video/')) return { label: 'VID', color: 'text-rose-400' };
  if (mimeType.startsWith('audio/')) return { label: 'AUD', color: 'text-amber-400' };
  if (mimeType.includes('pdf')) return { label: 'PDF', color: 'text-cyan-400' };
  return { label: 'FILE', color: 'text-slate-400' };
}

function InlineRenameInput({
  initialValue,
  onSave,
  onCancel,
}: {
  initialValue: string;
  onSave: (val: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') {
      const trimmed = value.trim();
      if (trimmed) onSave(trimmed);
      else onCancel();
    }
    if (e.key === 'Escape') onCancel();
  }

  return (
    <input
      ref={inputRef}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={handleKeyDown}
      onBlur={() => {
        const trimmed = value.trim();
        if (trimmed) onSave(trimmed);
        else onCancel();
      }}
      onClick={(e) => e.stopPropagation()}
      className="w-full rounded-lg border border-cyan-400/40 bg-slate-800 px-2 py-0.5 text-xs text-slate-100 outline-none focus:border-cyan-400/80"
    />
  );
}

export function ConversationSidebar({
  conversations,
  activeConversationId,
  onSelectConversation,
  onDeleteConversation,
  onRenameConversation,
  conversationMedia = [],
  onDeleteMedia,
  onPreviewMedia,
}: ConversationSidebarProps) {
  const [activeTab, setActiveTab] = useState<'history' | 'media'>('history');
  const [renamingId, setRenamingId] = useState<string | null>(null);

  async function handleRenameSave(id: string, newTitle: string) {
    setRenamingId(null);
    if (onRenameConversation) {
      await onRenameConversation(id, newTitle);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 border-b border-white/10">
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`flex-1 py-3 text-xs font-semibold uppercase tracking-[0.15em] transition ${
            activeTab === 'history'
              ? 'border-b-2 border-cyan-400 text-cyan-300'
              : 'text-slate-500 hover:text-slate-300'
          }`}
        >
          History
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('media')}
          className={`flex-1 py-3 text-xs font-semibold uppercase tracking-[0.15em] transition ${
            activeTab === 'media'
              ? 'border-b-2 border-cyan-400 text-cyan-300'
              : 'text-slate-500 hover:text-slate-300'
          }`}
        >
          Media
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {activeTab === 'history' && (
          <div className="flex flex-col gap-1">
            {conversations.length === 0 && (
              <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-500">
                No chats yet
              </div>
            )}
            {conversations.map((conv) => {
              const isActive = conv.id === activeConversationId;
              const title = conv.title && conv.title !== 'New Chat' ? conv.title : 'New Chat';
              const isRenaming = renamingId === conv.id;

              return (
                <div
                  key={conv.id}
                  className={`group flex items-start gap-1.5 rounded-xl border px-2.5 py-2 transition ${
                    isActive
                      ? 'border-cyan-400/30 bg-cyan-500/15 text-cyan-50'
                      : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    {isRenaming ? (
                      <InlineRenameInput
                        initialValue={title}
                        onSave={(val) => handleRenameSave(conv.id, val)}
                        onCancel={() => setRenamingId(null)}
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectConversation(conv.id)}
                        className="w-full text-left"
                      >
                        <span className="line-clamp-2 text-xs font-medium leading-snug">{title}</span>
                        <span className="mt-0.5 block text-[10px] text-slate-500">
                          {conv.message_count ?? 0} msg
                        </span>
                      </button>
                    )}
                  </div>

                  {!isRenaming && (
                    <div className="flex shrink-0 items-center gap-1 mt-0.5 opacity-0 group-hover:opacity-100 transition">
                      {onRenameConversation && (
                        <button
                          type="button"
                          onClick={() => setRenamingId(conv.id)}
                          className="flex h-5 w-5 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-400 hover:bg-cyan-500/15 hover:text-cyan-300 transition"
                          aria-label="Rename"
                        >
                          <PencilIcon />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteConversation(conv.id)}
                        className="flex h-5 w-5 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-400 hover:bg-red-500/15 hover:text-red-300 transition"
                        aria-label="Delete"
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'media' && (
          <div className="flex flex-col gap-2">
            {conversationMedia.length === 0 && (
              <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-4 text-center text-xs text-slate-500">
                {activeConversationId ? 'No media in this chat' : 'Select a chat to see media'}
              </div>
            )}
            {conversationMedia.map((m) => {
              const { label, color } = mediaTypeLabel(m.mime_type);
              const isImage = m.mime_type.startsWith('image/');
              const thumbSrc = m.thumb_path || m.file_path;
              return (
                <div
                  key={m.id}
                  className="group flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-2 transition hover:bg-white/10"
                >
                  <button
                    type="button"
                    onClick={() => onPreviewMedia?.(m)}
                    className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-slate-800 hover:ring-2 hover:ring-cyan-400/50 transition"
                    aria-label={`Preview ${m.original_name}`}
                  >
                    {(isImage || m.thumb_path) ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={thumbSrc}
                        alt={m.original_name}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className={`flex h-full w-full items-center justify-center text-[9px] font-bold uppercase ${color}`}>
                        {label}
                      </div>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onPreviewMedia?.(m)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className={`block text-[9px] font-bold uppercase ${color}`}>{label}</span>
                    <span className="mt-0.5 block truncate text-[10px] text-slate-300 leading-tight">
                      {m.original_name}
                    </span>
                  </button>

                  {onDeleteMedia && (
                    <button
                      type="button"
                      onClick={() => onDeleteMedia(m.id)}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-400 opacity-0 transition hover:bg-red-500/15 hover:text-red-300 group-hover:opacity-100"
                      aria-label="Delete media"
                    >
                      <TrashIcon />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3 w-3">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 6h18M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6M6 6l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3 w-3">
      <path strokeLinecap="round" strokeLinejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125" />
    </svg>
  );
}