'use client';

import { useEffect, useCallback } from 'react';
import { getMediaUrl } from '@/lib/api';

interface MediaLightboxProps {
  media: {
    id: string;
    original_name: string;
    mime_type: string;
    file_path?: string;   // ← already in the interface, just needs to be used
  };
  onClose: () => void;
}

export function MediaLightbox({ media, onClose }: MediaLightboxProps) {
  const mediaUrl = media.file_path || getMediaUrl(media.id);
  const mimeType = media.mime_type || '';

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
  }, [onClose]);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [handleKeyDown]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      {/* Close button */}
      <button
        type="button"
        onClick={onClose}
        className="absolute top-4 right-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20 transition"
        aria-label="Close preview"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>

      {/* File name */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 max-w-[70vw] truncate rounded-full border border-white/10 bg-black/60 px-4 py-1 text-xs text-slate-300">
        {media.original_name}
      </div>

      {/* Content */}
      <div
        className="max-h-[90vh] max-w-[90vw] overflow-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {mimeType.startsWith('image/') && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={mediaUrl}
            alt={media.original_name}
            className="max-h-[85vh] max-w-[85vw] rounded-2xl object-contain shadow-2xl"
          />
        )}

        {mimeType.startsWith('video/') && (
          <video
            controls
            autoPlay
            className="max-h-[85vh] max-w-[85vw] rounded-2xl shadow-2xl bg-black"
            src={mediaUrl}
          >
            <source src={mediaUrl} type={mimeType} />
          </video>
        )}

        {mimeType.startsWith('audio/') && (
          <div className="flex flex-col items-center gap-6 rounded-2xl border border-white/10 bg-slate-900/90 p-10 shadow-2xl min-w-[320px]">
            <div className="flex h-20 w-20 items-center justify-center rounded-full border border-amber-400/30 bg-amber-500/10">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-10 w-10 text-amber-300">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 9l10.5-3m0 6.553v3.75a2.25 2.25 0 01-1.632 2.163l-1.32.377a1.803 1.803 0 11-.99-3.467l2.31-.66a2.25 2.25 0 001.632-2.163zm0 0V2.25L9 5.25v10.303m0 0v3.75a2.25 2.25 0 01-1.632 2.163l-1.32.377a1.803 1.803 0 01-.99-3.467l2.31-.66A2.25 2.25 0 009 15.553z" />
              </svg>
            </div>
            <p className="text-sm text-slate-300 max-w-xs text-center truncate">{media.original_name}</p>
            <audio controls autoPlay className="w-72" src={mediaUrl} />
          </div>
        )}

        {mimeType === 'application/pdf' && (
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-white/10 bg-slate-900/90 p-6 shadow-2xl">
            <iframe
              src={`${mediaUrl}#toolbar=1`}
              className="w-[80vw] max-w-4xl h-[80vh] rounded-xl border border-white/10"
              title={media.original_name}
            />
            <a
              href={mediaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/20 bg-cyan-500/10 px-4 py-2 text-sm text-cyan-300 hover:bg-cyan-500/20 transition"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25" />
              </svg>
              Open in new tab
            </a>
          </div>
        )}

        {!mimeType.startsWith('image/') && !mimeType.startsWith('video/') && !mimeType.startsWith('audio/') && mimeType !== 'application/pdf' && (
          <div className="flex flex-col items-center gap-6 rounded-2xl border border-white/10 bg-slate-900/90 p-10 shadow-2xl">
            <div className="flex h-20 w-20 items-center justify-center rounded-full border border-cyan-400/30 bg-cyan-500/10">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-10 w-10 text-cyan-300">
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
              </svg>
            </div>
            <p className="text-sm text-slate-300">{media.original_name}</p>
            <a
              href={mediaUrl}
              target="_blank"
              rel="noopener noreferrer"
              download={media.original_name}
              className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/20 bg-cyan-500/10 px-4 py-2 text-sm text-cyan-300 hover:bg-cyan-500/20 transition"
            >
              Download file
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
