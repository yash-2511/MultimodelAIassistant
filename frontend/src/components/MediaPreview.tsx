'use client';

import Image from 'next/image';
import { Media } from '@/lib/types';

interface MediaPreviewProps {
  media: Media;
  className?: string;
}

export function MediaPreview({ media, className = '' }: MediaPreviewProps) {
  const mimeType = media.mime_type || '';

  if (mimeType.startsWith('image/')) {
    return (
      <div className={`overflow-hidden rounded-2xl border border-white/10 bg-white/5 ${className}`}>
        <Image
          src={media.thumb_path || media.file_path}
          alt={media.original_name || 'Uploaded image'}
          width={320}
          height={240}
          loading="lazy"
          className="h-auto w-full object-cover"
        />
      </div>
    );
  }

  if (mimeType.startsWith('video/')) {
    return (
      <video
        controls
        preload="none"
        poster={media.thumb_path || undefined}
        className={`w-full rounded-2xl border border-white/10 bg-black ${className}`}
      >
        <source src={media.file_path} type={mimeType} />
      </video>
    );
  }

  if (mimeType.startsWith('audio/')) {
    return <audio controls preload="none" className={`w-full ${className}`} src={media.file_path} />;
  }

  return (
    <div className={`rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-slate-300 ${className}`}>
      Document preview for {media.original_name}
    </div>
  );
}
