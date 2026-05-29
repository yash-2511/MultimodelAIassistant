'use client';

import { useRef } from 'react';
import { Media } from '@/lib/types';

interface BatchFileStripProps {
  files: Media[];
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (mediaId: string) => void;
}

function getMediaLabel(mimeType: string) {
  if (mimeType.startsWith('image/')) return 'IMG';
  if (mimeType.startsWith('video/')) return 'VID';
  if (mimeType.startsWith('audio/')) return 'AUD';
  if (mimeType.includes('pdf')) return 'PDF';
  return 'FILE';
}

export function BatchFileStrip({ files, onAddFiles, onRemoveFile }: BatchFileStripProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const openPicker = () => fileInputRef.current?.click();

  return (
    <div className="px-4 pb-3">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(event) => {
          const selectedFiles = Array.from(event.target.files || []);
          if (selectedFiles.length) onAddFiles(selectedFiles);
          event.target.value = '';
        }}
      />

      {files.length ? (
        <div className="flex items-center gap-2 overflow-x-auto rounded-2xl border border-white/10 bg-slate-950/70 px-3 py-2 backdrop-blur-xl">
          <button
            type="button"
            onClick={openPicker}
            className="inline-flex shrink-0 items-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-100 transition hover:border-cyan-300/50 hover:bg-cyan-500/15"
          >
            <PlusIcon />
            Batch
          </button>

          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">
            {files.map((file) => (
              <div key={file.id} className="flex min-w-0 items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-100">
                  {getMediaLabel(file.mime_type)}
                </span>
                <span className="min-w-0 max-w-[12rem] truncate">{file.original_name}</span>
                <button
                  type="button"
                  onClick={() => onRemoveFile(file.id)}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-200 transition hover:bg-white/10"
                  aria-label={`Remove ${file.original_name}`}
                >
                  <CloseIcon />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={openPicker}
            className="shrink-0 rounded-full border border-dashed border-slate-500/60 bg-white/5 px-3 py-1.5 text-xs text-slate-300 transition hover:border-cyan-400/40 hover:bg-cyan-500/10 hover:text-cyan-100"
          >
            + Add file
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-start">
          <button
            type="button"
            onClick={openPicker}
            className="inline-flex items-center gap-2 rounded-full border border-dashed border-slate-500/60 bg-white/5 px-3 py-1.5 text-xs text-slate-300 transition hover:border-cyan-400/40 hover:bg-cyan-500/10 hover:text-cyan-100"
          >
            <PlusIcon />
            Batch
          </button>
        </div>
      )}
    </div>
  );
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}