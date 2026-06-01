'use client';

import { useMemo, useState } from 'react';
import { Media } from '@/lib/types';
import { MediaLightbox } from '@/components/MediaLightbox';

interface MediaGallerySidebarProps {
  media: Media[];
  onAttach?: (mediaId: string) => void;
  onDelete?: (mediaId: string) => void;
}

export function MediaGallerySidebar({ media, onAttach, onDelete }: MediaGallerySidebarProps) {
  const [page, setPage] = useState(1);
  const [lightboxMedia, setLightboxMedia] = useState<Media | null>(null);
  const perPage = 10;
  const pageCount = Math.max(1, Math.ceil(media.length / perPage));
  const currentMedia = useMemo(() => media.slice((page - 1) * perPage, page * perPage), [media, page]);

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-3 border-t border-white/10 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-400">Media Gallery</h2>
          <span className="text-xs text-slate-500">{media.length} items</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {currentMedia.map((item) => (
            <div key={item.id} className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/5">
              {/* Clicking the thumbnail opens the lightbox preview */}
              <button type="button" onClick={() => setLightboxMedia(item)} className="block w-full text-left">
                {item.mime_type.startsWith('image/') ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.thumb_path || item.file_path}
                    alt={item.original_name}
                    loading="lazy"
                    className="h-24 w-full object-cover"
                  />
                ) : (
                  <div className="flex h-24 items-center justify-center px-2 text-center text-xs text-slate-300">
                    {item.mime_type.split('/')[0].toUpperCase()}
                  </div>
                )}
              </button>

              <div className="absolute inset-x-0 bottom-0 hidden bg-slate-950/80 p-2 text-[11px] text-slate-200 group-hover:block">
                <p className="truncate">{item.original_name}</p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  {/* "Add" attaches to chat, "Preview" opens lightbox */}
                  <button type="button" onClick={() => onAttach?.(item.id)} className="rounded-md bg-cyan-500/20 px-2 py-1 text-cyan-100">Add</button>
                  <button type="button" onClick={() => setLightboxMedia(item)} className="rounded-md bg-violet-500/20 px-2 py-1 text-violet-100">Preview</button>
                  <button type="button" onClick={() => onDelete?.(item.id)} className="rounded-md bg-white/10 px-2 py-1 text-slate-200">Delete</button>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-auto flex items-center justify-between text-xs text-slate-400">
          <button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} className="rounded-lg border border-white/10 px-3 py-1.5 disabled:opacity-40" disabled={page === 1}>Prev</button>
          <span>Page {page} / {pageCount}</span>
          <button type="button" onClick={() => setPage((value) => Math.min(pageCount, value + 1))} className="rounded-lg border border-white/10 px-3 py-1.5 disabled:opacity-40" disabled={page >= pageCount}>Next</button>
        </div>
      </div>

      {/* Lightbox — renders outside the scrollable container to avoid overflow clipping */}
      {lightboxMedia && (
        <MediaLightbox
          media={lightboxMedia}
          onClose={() => setLightboxMedia(null)}
        />
      )}
    </>
  );
}