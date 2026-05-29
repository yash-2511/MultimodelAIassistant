'use client';

import { useState } from 'react';
import { batchMedia, uploadFile } from '@/lib/api';

interface BatchRow {
  id: string;
  name: string;
  status: 'pending' | 'uploading' | 'processing' | 'done' | 'error';
  result?: string;
  error?: string;
}

function createId() {
  return globalThis.crypto.randomUUID();
}

interface BatchUploadViewProps {
  onError?: (message: string) => void;
}

export function BatchUploadView({ onError }: BatchUploadViewProps) {
  const [query, setQuery] = useState('Summarize this media briefly.');
  const [rows, setRows] = useState<BatchRow[]>([]);
  const [processing, setProcessing] = useState(false);

  async function handleFiles(files: FileList | null) {
    const fileArray = files ? Array.from(files) : [];
    if (!fileArray.length) return;

    const initialRows = fileArray.map((file) => ({ id: createId(), name: file.name, status: 'pending' as const }));
    setRows(initialRows);
    setProcessing(true);

    for (let i = 0; i < fileArray.length; i += 1) {
      const file = fileArray[i];
      const rowId = initialRows[i].id;
      try {
        setRows((prev) => prev.map((row) => row.id === rowId ? { ...row, status: 'uploading' } : row));
        const upload = await uploadFile(file);

        setRows((prev) => prev.map((row) => row.id === rowId ? { ...row, status: 'processing' } : row));
        const batch = await batchMedia([upload.mediaId], query);
        const result = batch.results[0]?.result;
        setRows((prev) => prev.map((row) => row.id === rowId ? { ...row, status: 'done', result: typeof result === 'string' ? result : JSON.stringify(result) } : row));
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Batch item failed';
        setRows((prev) => prev.map((row) => row.id === rowId ? { ...row, status: 'error', error: message } : row));
        onError?.(message);
      }
    }

    setProcessing(false);
  }

  return (
    <section className="space-y-3 rounded-3xl border border-white/10 bg-white/5 p-4">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <h3 className="text-sm font-semibold text-slate-100">Batch Processing</h3>
        <input
          type="file"
          multiple
          onChange={(event) => void handleFiles(event.target.files)}
          className="text-xs text-slate-300 file:mr-3 file:rounded-lg file:border file:border-white/20 file:bg-white/10 file:px-3 file:py-1.5 file:text-slate-100"
        />
      </div>

      <textarea
        rows={2}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        className="w-full rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-sm text-slate-200"
      />

      <div className="grid gap-2 md:grid-cols-2">
        {rows.map((row) => (
          <article key={row.id} className="rounded-xl border border-white/10 bg-slate-950/60 p-3 text-sm">
            <p className="truncate font-medium text-slate-100">{row.name}</p>
            <p className="text-xs text-slate-400">Status: {row.status}</p>
            {row.result ? <p className="mt-2 text-xs text-slate-200">{row.result}</p> : null}
            {row.error ? <p className="mt-2 text-xs text-red-300">{row.error}</p> : null}
          </article>
        ))}
      </div>

      {processing ? <p className="text-xs text-cyan-200">Processing files sequentially...</p> : null}
    </section>
  );
}
