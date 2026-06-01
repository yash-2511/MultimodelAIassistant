'use client';

import ReactMarkdown from 'react-markdown';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/cjs/styles/prism';
import { Message } from '@/lib/types';
import { useState } from 'react';
import { MediaLightbox } from '@/components/MediaLightbox';

interface ChatMessageProps {
  message: Message;
  mediaLookup?: (mediaId: string) => { id: string; original_name: string; file_path: string; thumb_path: string | null; mime_type: string; size: number; metadata: any; created_at: number } | undefined;
}

function getMediaLabel(mimeType: string) {
  if (mimeType.startsWith('image/')) return 'IMG';
  if (mimeType.startsWith('video/')) return 'VID';
  if (mimeType.startsWith('audio/')) return 'AUD';
  if (mimeType.includes('pdf')) return 'PDF';
  return 'FILE';
}

function getMediaColor(mimeType: string) {
  if (mimeType.startsWith('image/')) return 'border-violet-400/30 bg-violet-500/10 text-violet-100';
  if (mimeType.startsWith('video/')) return 'border-rose-400/30 bg-rose-500/10 text-rose-100';
  if (mimeType.startsWith('audio/')) return 'border-amber-400/30 bg-amber-500/10 text-amber-100';
  return 'border-cyan-400/20 bg-cyan-500/10 text-cyan-100';
}

// WhatsApp-style media preview card in user bubbles
function MediaPreviewCard({
  media,
  onClick,
}: {
  media: { id: string; original_name: string; mime_type: string; file_path?: string; thumb_path?: string | null };
  onClick: () => void;
}) {
  const isImage = media.mime_type.startsWith('image/');
  const isVideo = media.mime_type.startsWith('video/');
  const isAudio = media.mime_type.startsWith('audio/');
  const isPdf   = media.mime_type.includes('pdf');

  // Prefer thumb_path for images/videos; fall back to file_path for images only
  const thumbSrc = media.thumb_path || (isImage ? media.file_path : null);

  if (isImage || isVideo) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="group relative overflow-hidden rounded-2xl border border-white/10 bg-slate-800/60 shadow-md transition hover:brightness-110 active:scale-95"
        style={{ width: 180, height: 120 }}
        title={media.original_name}
      >
        {thumbSrc ? (
          <img
            src={thumbSrc}
            alt={media.original_name}
            className="h-full w-full object-cover"
            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-slate-700/60">
            {isVideo ? <VideoIcon /> : <ImageIcon />}
          </div>
        )}
        {/* Play overlay for video */}
        {isVideo && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/30 group-hover:bg-black/20 transition">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20 backdrop-blur-sm border border-white/30">
              <PlayIcon />
            </div>
          </div>
        )}
        {/* Filename bar */}
        <div className="absolute bottom-0 left-0 right-0 bg-black/50 px-2 py-1 backdrop-blur-sm">
          <p className="truncate text-[10px] text-white/80">{media.original_name}</p>
        </div>
      </button>
    );
  }

  if (isAudio) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="flex items-center gap-2.5 rounded-2xl border border-amber-400/20 bg-amber-500/10 px-3 py-2.5 text-amber-100 shadow-md transition hover:brightness-110 active:scale-95"
        style={{ maxWidth: 220 }}
        title={media.original_name}
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-500/20 border border-amber-400/20">
          <AudioWaveIcon />
        </div>
        <div className="min-w-0 text-left">
          <p className="truncate text-xs font-medium text-amber-100">{media.original_name}</p>
          <p className="text-[10px] text-amber-300/70 mt-0.5">Audio • tap to play</p>
        </div>
      </button>
    );
  }

  if (isPdf) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="flex items-center gap-2.5 rounded-2xl border border-cyan-400/20 bg-cyan-500/10 px-3 py-2.5 text-cyan-100 shadow-md transition hover:brightness-110 active:scale-95"
        style={{ maxWidth: 220 }}
        title={media.original_name}
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-cyan-500/20 border border-cyan-400/20">
          <PdfIcon />
        </div>
        <div className="min-w-0 text-left">
          <p className="truncate text-xs font-medium text-cyan-100">{media.original_name}</p>
          <p className="text-[10px] text-cyan-300/70 mt-0.5">PDF Document</p>
        </div>
      </button>
    );
  }

  // Generic file fallback
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-xs cursor-pointer hover:brightness-110 transition ${getMediaColor(media.mime_type)}`}
    >
      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/15 text-[8px] font-bold uppercase">
        {getMediaLabel(media.mime_type)}
      </span>
      <span className="max-w-[160px] truncate">{media.original_name}</span>
    </button>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="white" className="h-5 w-5 ml-0.5">
      <path d="M8 5.14v14.72a1 1 0 001.55.83l11-7.36a1 1 0 000-1.66l-11-7.36A1 1 0 008 5.14z" />
    </svg>
  );
}
function VideoIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-8 w-8 text-slate-400">
      <path strokeLinecap="round" strokeLinejoin="round" d="m15.75 10.5 4.72-2.796a.75.75 0 0 1 1.125.652v6.288a.75.75 0 0 1-1.125.652l-4.72-2.796v-4z" />
      <rect x="2.25" y="6.75" width="13.5" height="10.5" rx="2.25" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function ImageIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-8 w-8 text-slate-400">
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75 7.5 10.5l4.5 4.5 3-3 4.5 4.5" />
      <rect x="2.25" y="3.75" width="19.5" height="16.5" rx="2.25" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function AudioWaveIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4 text-amber-300">
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" />
    </svg>
  );
}
function PdfIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4 text-cyan-300">
      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
    </svg>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback: select all text
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-slate-400 hover:bg-white/10 hover:text-slate-200 transition"
      aria-label="Copy message"
    >
      {copied ? (
        <>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3 w-3 text-emerald-400">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
          </svg>
          <span className="text-emerald-400">Copied</span>
        </>
      ) : (
        <>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3 w-3">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 01-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 011.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 00-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 01-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 00-3.375-3.375h-1.5a1.125 1.125 0 01-1.125-1.125v-1.5a3.375 3.375 0 00-3.375-3.375H9.75" />
          </svg>
          Copy
        </>
      )}
    </button>
  );
}

export function ChatMessage({ message, mediaLookup }: ChatMessageProps) {
  const isUser = message.role === 'user';

  // FIX: lightboxMedia now includes file_path so MediaLightbox can use the direct Supabase URL
  const [lightboxMedia, setLightboxMedia] = useState<{
    id: string;
    original_name: string;
    mime_type: string;
    file_path?: string;
  } | null>(null);

  // Only show media badges on USER messages
  const mediaBadges = isUser && message.mediaIds.length > 0
    ? message.mediaIds.map((mediaId) => mediaLookup?.(mediaId)).filter(Boolean)
    : [];

  return (
    <>
      <div className={`group flex ${isUser ? 'justify-end' : 'justify-start'} py-1.5`}>
        <div className={`max-w-[min(85%,44rem)] rounded-3xl border px-4 py-3 shadow-glow ${isUser ? 'border-cyan-400/20 bg-cyan-500/10 text-cyan-50' : 'border-white/10 bg-slate-900/70 text-slate-100'}`}>

          {/* Clickable media badges — user side only */}
          {mediaBadges.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2">
              {mediaBadges.map((media) =>
                media && (
                  <MediaPreviewCard
                    key={media.id}
                    media={media}
                    onClick={() => setLightboxMedia({
                      id: media.id,
                      original_name: media.original_name,
                      mime_type: media.mime_type,
                      file_path: media.file_path,
                    })}
                  />
                )
              )}
            </div>
          )}

          {message.type === 'loading' ? (
            <div className="flex items-center gap-2 text-sm text-slate-300">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 animate-pulse" />
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 animate-pulse [animation-delay:0.2s]" />
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-300 animate-pulse [animation-delay:0.4s]" />
            </div>
          ) : (
            <div className="prose prose-invert prose-sm max-w-none">
              <ReactMarkdown
                components={{
                  code({ inline, className, children, ...props }: any) {
                    const match = /language-(\w+)/.exec(className || '');
                    return !inline && match ? (
                      <SyntaxHighlighter style={oneDark} language={match[1]} PreTag="div" customStyle={{ borderRadius: '0.75rem', marginTop: '0.5rem', marginBottom: '0.5rem', fontSize: '0.8rem' }} {...props}>
                        {String(children).replace(/\n$/, '')}
                      </SyntaxHighlighter>
                    ) : (
                      <code className="rounded bg-white/10 px-1 py-0.5 text-[0.88em]" {...props}>{children}</code>
                    );
                  }
                }}
              >
                {message.content || '_No content yet_'}
              </ReactMarkdown>
            </div>
          )}

          {/* Copy button — only for completed assistant messages */}
          {!isUser && message.type !== 'loading' && message.content && (
            <div className="mt-2 flex justify-end opacity-0 group-hover:opacity-100 transition-opacity">
              <CopyButton text={message.content} />
            </div>
          )}
        </div>
      </div>

      {/* Lightbox */}
      {lightboxMedia && (
        <MediaLightbox
          media={lightboxMedia}
          onClose={() => setLightboxMedia(null)}
        />
      )}
    </>
  );
}