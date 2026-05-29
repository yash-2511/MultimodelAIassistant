'use client';

import ReactMarkdown from 'react-markdown';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/cjs/styles/prism';
import { Message } from '@/lib/types';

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

// Compact inline badge — shown in user bubble only, no large previews
function MediaBadge({ media }: { media: { id: string; original_name: string; mime_type: string } }) {
  return (
    <div className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-xs ${getMediaColor(media.mime_type)}`}>
      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/15 text-[8px] font-bold uppercase">
        {getMediaLabel(media.mime_type)}
      </span>
      <span className="max-w-[160px] truncate">{media.original_name}</span>
    </div>
  );
}

export function ChatMessage({ message, mediaLookup }: ChatMessageProps) {
  const isUser = message.role === 'user';

  // Only show media badges on USER messages — never on assistant messages
  const mediaBadges = isUser && message.mediaIds.length > 0
    ? message.mediaIds.map((mediaId) => mediaLookup?.(mediaId)).filter(Boolean)
    : [];

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} py-1.5`}>
      <div className={`max-w-[min(85%,44rem)] rounded-3xl border px-4 py-3 shadow-glow ${isUser ? 'border-cyan-400/20 bg-cyan-500/10 text-cyan-50' : 'border-white/10 bg-slate-900/70 text-slate-100'}`}>

        {/* Compact media badges — user side only */}
        {mediaBadges.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {mediaBadges.map((media) => media && <MediaBadge key={media.id} media={media} />)}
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
      </div>
    </div>
  );
}