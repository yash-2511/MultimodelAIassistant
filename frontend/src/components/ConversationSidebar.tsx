'use client';

import Image from 'next/image';
import { useState } from 'react';
import { Conversation, Media } from '@/lib/types';
import { getThumbUrl } from '@/lib/api';

interface ConversationSidebarProps {
  conversations: Conversation[];
  activeConversationId: string;
  onSelectConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  conversationMedia?: Media[];
  onDeleteMedia?: (mediaId: string) => void;
}

function mediaTypeLabel(mimeType: string): { label: string; color: string } {
  if (mimeType.startsWith('image/')) return { label: 'IMG', color: 'text-violet-400' };
  if (mimeType.startsWith('video/')) return { label: 'VID', color: 'text-rose-400' };
  if (mimeType.startsWith('audio/')) return { label: 'AUD', color: 'text-amber-400' };
  if (mimeType.includes('pdf')) return { label: 'PDF', color: 'text-cyan-400' };
  return { label: 'FILE', color: 'text-slate-400' };
}

export function ConversationSidebar({
  conversations,
  activeConversationId,
  onSelectConversation,
  onDeleteConversation,
  conversationMedia = [],
  onDeleteMedia,
}: ConversationSidebarProps) {
  const [activeTab, setActiveTab] = useState<'history' | 'media'>('history');

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Tab bar */}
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

      {/* Tab content */}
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
              const title =
                conv.title && conv.title !== 'New Chat' ? conv.title : 'New Chat';
              return (
                <div
                  key={conv.id}
                  className={`group flex items-start gap-1.5 rounded-xl border px-2.5 py-2 transition ${
                    isActive
                      ? 'border-cyan-400/30 bg-cyan-500/15 text-cyan-50'
                      : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectConversation(conv.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="line-clamp-2 text-xs font-medium leading-snug">{title}</span>
                    <span className="mt-0.5 block text-[10px] text-slate-500">
                      {conv.message_count ?? 0} msg
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteConversation(conv.id)}
                    className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-400 opacity-0 transition hover:bg-red-500/15 hover:text-red-300 group-hover:opacity-100"
                    aria-label="Delete"
                  >
                    <TrashIcon />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'media' && (
          <div className="flex flex-col gap-2">
            {conversationMedia.length === 0 && (
              <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-4 text-center text-xs text-slate-500">
                {activeConversationId
                  ? 'No media in this chat'
                  : 'Select a chat to see media'}
              </div>
            )}
            {conversationMedia.map((m) => {
              const { label, color } = mediaTypeLabel(m.mime_type);
              const isImage = m.mime_type.startsWith('image/');
              const thumbSrc = getThumbUrl(m.id);
              return (
                <div
                  key={m.id}
                  className="group flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-2 transition hover:bg-white/10"
                >
                  {/* Thumbnail */}
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-slate-800">
                    {isImage ? (
                      <Image
                        src={thumbSrc}
                        alt={m.original_name}
                        width={48}
                        height={48}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className={`flex h-full w-full items-center justify-center text-[9px] font-bold uppercase ${color}`}>
                        {label}
                      </div>
                    )}
                  </div>

                  {/* Info */}
                  <div className="min-w-0 flex-1">
                    <span className={`block text-[9px] font-bold uppercase ${color}`}>{label}</span>
                    <span className="mt-0.5 block truncate text-[10px] text-slate-300 leading-tight">
                      {m.original_name}
                    </span>
                  </div>

                  {/* Delete */}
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