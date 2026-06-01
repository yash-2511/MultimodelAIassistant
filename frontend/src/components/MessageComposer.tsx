'use client';

import { KeyboardEvent, useRef, useState, useCallback, DragEvent, useEffect } from 'react';
import { Media } from '@/lib/types';

interface MessageComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop?: () => void;
  isStreaming?: boolean;
  disabled?: boolean;
  attachments: Media[];
  onAttachFiles: (files: File[], onProgress?: (name: string, pct: number) => void) => void;
  onRemoveAttachment: (mediaId: string) => void;
}

function getMediaLabel(mimeType: string) {
  if (mimeType.startsWith('image/')) return 'IMG';
  if (mimeType.startsWith('video/')) return 'VID';
  if (mimeType.startsWith('audio/')) return 'AUD';
  if (mimeType.includes('pdf')) return 'PDF';
  return 'FILE';
}

function getMediaChipStyle(mimeType: string) {
  if (mimeType.startsWith('image/')) return 'border-violet-400/30 bg-violet-500/10 text-violet-100';
  if (mimeType.startsWith('video/')) return 'border-rose-400/30 bg-rose-500/10 text-rose-100';
  if (mimeType.startsWith('audio/')) return 'border-amber-400/30 bg-amber-500/10 text-amber-100';
  return 'border-cyan-400/20 bg-cyan-500/10 text-cyan-100';
}

// ── Upload Modal ──────────────────────────────────────────────────────────────
interface UploadModalProps {
  onClose: () => void;
  onFiles: (files: File[]) => void;
  uploadProgress: number | null;
  uploadingName: string | null;
}

function UploadModal({ onClose, onFiles, uploadProgress, uploadingName }: UploadModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setDragging(false);
      const files = Array.from(e.dataTransfer.files);
      if (files.length) onFiles(files);
    },
    [onFiles]
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-sm" />
      <div
        className="relative w-full max-w-md rounded-3xl border border-white/10 bg-slate-900 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-200">Upload Files</h2>
          <button
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-400 hover:text-slate-200"
          >
            <XIcon />
          </button>
        </div>

        <div
          onDrop={handleDrop}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onClick={() => inputRef.current?.click()}
          className={`flex cursor-pointer flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed p-10 transition-all ${
            dragging
              ? 'border-cyan-400/70 bg-cyan-500/10'
              : 'border-white/15 bg-white/5 hover:border-cyan-400/40 hover:bg-cyan-500/5'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              if (files.length) onFiles(files);
              e.target.value = '';
            }}
          />
          <UploadCloudIcon />
          <div className="text-center">
            <p className="text-sm font-medium text-slate-200">Drop files here or click to browse</p>
            <p className="mt-1 text-xs text-slate-500">Images, video, audio, PDF supported</p>
          </div>
        </div>

        {uploadProgress !== null && uploadingName && (
          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="truncate text-slate-300">{uploadingName}</span>
              <span className="ml-2 shrink-0 font-semibold text-cyan-300">{uploadProgress}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-sky-500 transition-all duration-150"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Speech-to-Text Hook ───────────────────────────────────────────────────────
function useSpeechToText(onResult: (text: string) => void) {
  const recognitionRef = useRef<any>(null);
  const [isListening, setIsListening] = useState(false);
  // Must be state (not a plain variable) so SSR and client initial renders
  // both see false. The real check runs in useEffect (client-only), which
  // avoids the React hydration mismatch caused by window being undefined on
  // the server.
  const [supported, setSupported] = useState(false);

  useEffect(() => {
    setSupported(
      'SpeechRecognition' in window || 'webkitSpeechRecognition' in window
    );
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  function toggle() {
    if (!supported) return;

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onerror = () => setIsListening(false);
    recognition.onresult = (event: any) => {
      const transcript = Array.from(event.results as any[])
        .map((r: any) => r[0].transcript)
        .join('');
      onResult(transcript);
    };

    recognitionRef.current = recognition;
    recognition.start();
  }

  return { isListening, toggle, supported };
}

// ── Composer ─────────────────────────────────────────────────────────────────
export function MessageComposer({
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
  disabled,
  attachments,
  onAttachFiles,
  onRemoveAttachment,
}: MessageComposerProps) {
  const [showModal, setShowModal] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadingName, setUploadingName] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const speech = useSpeechToText((transcript) => {
    onChange(value ? `${value} ${transcript}` : transcript);
    // auto-resize after injecting text
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
    });
  });

  const handleFiles = async (files: File[]) => {
    setShowModal(false);
    onAttachFiles(files, (name, pct) => {
      setUploadingName(name);
      setUploadProgress(pct);
      if (pct >= 100) {
        setTimeout(() => {
          setUploadProgress(null);
          setUploadingName(null);
        }, 800);
      }
    });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      onSend();
    }
  };

  const autoResize = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  };

  return (
    <>
      {showModal && (
        <UploadModal
          onClose={() => setShowModal(false)}
          onFiles={handleFiles}
          uploadProgress={uploadProgress}
          uploadingName={uploadingName}
        />
      )}

      <div className="shrink-0 border-t border-white/10 bg-slate-950/80 px-4 py-3 backdrop-blur-xl">
        {/* Global upload progress bar — visible outside modal when uploading */}
        {uploadProgress !== null && uploadingName && (
          <div className="mb-2 space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="truncate text-slate-400">{uploadingName}</span>
              <span className="ml-2 shrink-0 font-semibold text-cyan-300">{uploadProgress}%</span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-sky-500 transition-all duration-150"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        <div className="rounded-[1.6rem] border border-white/10 bg-slate-900/80 shadow-glow">

          {/* Attachment chips row */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 px-4 pt-3">
              {attachments.map((file) => {
                const isImage = file.mime_type.startsWith('image/');
                const isVideo = file.mime_type.startsWith('video/');
                const thumbSrc = file.thumb_path || (isImage ? file.file_path : null);
                const hasThumb = !!(thumbSrc && (isImage || isVideo));

                return hasThumb ? (
                  // Thumbnail chip for images/videos
                  <div key={file.id} className="relative group">
                    <div className="relative overflow-hidden rounded-xl border border-white/10 bg-slate-800/60 shadow-md"
                         style={{ width: 64, height: 48 }}>
                      <img src={thumbSrc!} alt={file.original_name}
                           className="h-full w-full object-cover" />
                      {isVideo && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                          <svg viewBox="0 0 24 24" fill="white" className="h-4 w-4 ml-0.5 opacity-90">
                            <path d="M8 5.14v14.72a1 1 0 001.55.83l11-7.36a1 1 0 000-1.66l-11-7.36A1 1 0 008 5.14z" />
                          </svg>
                        </div>
                      )}
                    </div>
                    <button type="button" onClick={() => onRemoveAttachment(file.id)}
                      className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-slate-900 border border-white/20 text-slate-300 hover:bg-red-500 hover:text-white transition shadow">
                      <XIcon />
                    </button>
                  </div>
                ) : (
                  // Text chip for audio / PDF / other
                  <div key={file.id}
                    className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${getMediaChipStyle(file.mime_type)}`}>
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/15 text-[8px] font-bold uppercase">
                      {getMediaLabel(file.mime_type)}
                    </span>
                    <span className="max-w-[140px] truncate">{file.original_name}</span>
                    <button type="button" onClick={() => onRemoveAttachment(file.id)}
                      className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/25">
                      <XIcon />
                    </button>
                  </div>
                );
              })}
              <button
                type="button"
                onClick={() => setShowModal(true)}
                className="flex items-center gap-1 rounded-full border border-dashed border-slate-500/50 bg-white/5 px-2.5 py-1 text-xs text-slate-400 hover:border-cyan-400/40 hover:text-cyan-200 transition"
              >
                <PlusIcon />
                Add
              </button>
            </div>
          )}

          {/* Input row */}
          <div className="flex items-end gap-2 px-3 py-2">
            {/* Attach */}
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-400 transition hover:border-cyan-400/40 hover:bg-cyan-500/10 hover:text-cyan-200"
              aria-label="Attach files"
            >
              <PaperclipIcon />
            </button>

            <textarea
              ref={textareaRef}
              value={value}
              onChange={(e) => { onChange(e.target.value); autoResize(); }}
              onKeyDown={handleKeyDown}
              rows={1}
              placeholder="Ask about the uploaded media..."
              className="min-h-[36px] flex-1 resize-none bg-transparent py-2 text-sm text-slate-100 outline-none placeholder:text-slate-500"
              style={{ height: '36px' }}
            />

            {/* Mic */}
            {speech.supported && (
              <button
                type="button"
                onClick={speech.toggle}
                className={`mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
                  speech.isListening
                    ? 'border-red-400/50 bg-red-500/20 text-red-300 animate-pulse'
                    : 'border-white/10 bg-white/5 text-slate-400 hover:border-cyan-400/40 hover:bg-cyan-500/10 hover:text-cyan-200'
                }`}
                aria-label={speech.isListening ? 'Stop recording' : 'Start voice input'}
              >
                <MicIcon />
              </button>
            )}

            {/* Stop / Send */}
            {isStreaming ? (
              <button
                type="button"
                onClick={onStop}
                className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-red-600 text-white transition hover:brightness-110 animate-pulse"
                aria-label="Stop generation"
              >
                <StopIcon />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSend}
                disabled={disabled}
                className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-sky-500 text-slate-950 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Send"
              >
                <SendIcon />
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function PaperclipIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
      <path strokeLinecap="round" strokeLinejoin="round" d="M21.44 11.05 12 20.49a6 6 0 0 1-8.49-8.49l9.9-9.9a4 4 0 1 1 5.66 5.66l-9.9 9.9a2 2 0 0 1-2.83-2.83l8.49-8.49" />
    </svg>
  );
}
function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
      <rect x="9" y="2" width="6" height="12" rx="3" strokeLinecap="round" strokeLinejoin="round" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 10a7 7 0 0 0 14 0M12 19v3M9 22h6" />
    </svg>
  );
}
function StopIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
      <rect x="5" y="5" width="14" height="14" rx="2" />
    </svg>
  );
}
function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h13" />
      <path strokeLinecap="round" strokeLinejoin="round" d="m13 6 6 6-6 6" />
    </svg>
  );
}
function XIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="h-2.5 w-2.5">
      <path strokeLinecap="round" strokeLinejoin="round" d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}
function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3 w-3">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
    </svg>
  );
}
function UploadCloudIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-10 w-10 text-slate-500">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 16.5V9.75m0 0 3 3m-3-3-3 3M6.75 19.5a4.5 4.5 0 0 1-1.41-8.775 5.25 5.25 0 0 1 10.338-2.32 5.75 5.75 0 0 1 1.341 11.098" />
    </svg>
  );
}