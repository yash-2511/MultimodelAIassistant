'use client';

import { useEffect, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { Media } from '@/lib/types';
import { useMediaUpload } from '@/hooks/useMediaUpload';
import { getApiBaseUrl } from '@/lib/api';

interface MediaUploaderProps {
  onUploaded?: (media: Media) => void;
  onError?: (message: string) => void;
}

const ACCEPT = {
  'image/*': ['.png', '.jpg', '.jpeg', '.webp', '.gif'],
  'video/*': ['.mp4', '.mov', '.webm', '.mkv'],
  'audio/*': ['.mp3', '.wav', '.m4a', '.ogg', '.flac'],
  'application/pdf': ['.pdf'],
  'text/plain': ['.txt'],
  'application/msword': ['.doc'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx']
};

export function MediaUploader({ onUploaded, onError }: MediaUploaderProps) {
  const { upload, progress, status, error } = useMediaUpload();
  const [lastFileName, setLastFileName] = useState('');

  async function handleFiles(files: File[]) {
    const file = files[0];
    if (!file) return;

    setLastFileName(file.name);
    try {
      const response = await upload(file);
      const media: Media = {
        id: response.mediaId,
        original_name: file.name,
        file_path: '',
        thumb_path: response.thumbUrl ? `${getApiBaseUrl()}${response.thumbUrl}` : null,
        mime_type: file.type || response.metadata.mime,
        size: file.size,
        metadata: response.metadata,
        created_at: Date.now()
      };
      onUploaded?.(media);
    } catch (uploadError) {
      const message = uploadError instanceof Error ? uploadError.message : 'Upload failed';
      onError?.(message);
    }
  }

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: ACCEPT,
    multiple: true,
    onDrop: handleFiles
  });

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const item = Array.from(event.clipboardData?.items || []).find((entry) => entry.type.startsWith('image/'));
      if (!item) return;
      const blob = item.getAsFile();
      if (!blob) return;
      void handleFiles([new File([blob], `pasted-${Date.now()}.png`, { type: blob.type })]);
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  return (
    <div {...getRootProps()} className="relative rounded-3xl border border-dashed border-cyan-400/30 bg-white/5 p-4 transition hover:border-cyan-300/60">
      <input {...getInputProps()} />
      {isDragActive && (
        <div className="absolute inset-0 z-10 flex items-center justify-center rounded-3xl bg-cyan-500/15 text-sm font-medium text-cyan-100 backdrop-blur-sm">
          Drop files to upload
        </div>
      )}

      <div className="space-y-3">
        <div>
          <p className="text-sm font-medium text-slate-100">Upload media</p>
          <p className="text-xs text-slate-400">Drag and drop, click, or paste an image from the clipboard.</p>
        </div>

        {lastFileName ? <p className="text-xs text-slate-300">Last file: {lastFileName}</p> : null}

        <div className="h-2 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-sky-500 transition-all" style={{ width: `${progress}%` }} />
        </div>

        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>Status: {error ? 'error' : status}</span>
          <span>{progress}%</span>
        </div>

        {error ? <p className="text-xs text-red-300">{error}</p> : null}
      </div>
    </div>
  );
}
