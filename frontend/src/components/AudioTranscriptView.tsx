'use client';

interface AudioTranscriptViewProps {
  audioUrl: string;
  transcript: { start: number; end: number; text: string }[];
  summary?: string;
  actionItems?: string[];
}

export function AudioTranscriptView({ audioUrl, transcript, summary, actionItems }: AudioTranscriptViewProps) {
  return (
    <section className="space-y-4 rounded-3xl border border-white/10 bg-white/5 p-4">
      <audio controls preload="none" className="w-full" src={audioUrl} />

      <div className="max-h-64 space-y-2 overflow-y-auto rounded-2xl border border-white/10 bg-slate-950/60 p-3">
        {transcript.map((segment) => (
          <button key={`${segment.start}-${segment.end}`} type="button" className="block w-full rounded-xl px-3 py-2 text-left text-sm text-slate-200 hover:bg-white/5">
            <span className="mr-2 text-xs text-cyan-300">{segment.start.toFixed(2)}s</span>
            {segment.text}
          </button>
        ))}
      </div>

      {summary ? <p className="text-sm text-slate-200"><span className="font-semibold text-cyan-300">Summary:</span> {summary}</p> : null}

      {actionItems?.length ? (
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-200">
          {actionItems.map((item) => <li key={item}>{item}</li>)}
        </ul>
      ) : null}
    </section>
  );
}
