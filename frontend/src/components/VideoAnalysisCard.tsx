'use client';

import Image from 'next/image';
import { FrameDescription } from '@/lib/types';

interface VideoAnalysisCardProps {
  frames: FrameDescription[];
  metadata?: Record<string, unknown>;
  onSelectFrame?: (timestamp: number) => void;
}

export function VideoAnalysisCard({ frames, metadata, onSelectFrame }: VideoAnalysisCardProps) {
  return (
    <section className="space-y-4 rounded-3xl border border-white/10 bg-white/5 p-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {frames.map((frame) => (
          <div key={`${frame.fileName}-${frame.timestamp}`} className="overflow-hidden rounded-2xl border border-white/10 bg-slate-950/60">
            <Image src={frame.filePath} alt={frame.fileName} width={240} height={140} loading="lazy" className="h-32 w-full object-cover" />
            <div className="space-y-1 p-3 text-xs text-slate-300">
              <p className="font-medium text-slate-100">{frame.timestamp}s</p>
              <p>{frame.description || 'No frame description available'}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto">
        <div className="flex min-w-max gap-2">
          {frames.map((frame) => (
            <button
              key={`timeline-${frame.fileName}-${frame.timestamp}`}
              type="button"
              onClick={() => onSelectFrame?.(frame.timestamp)}
              className="group overflow-hidden rounded-lg border border-white/10 bg-slate-950/70"
            >
              <Image src={frame.filePath} alt={`${frame.fileName}-timeline`} width={80} height={50} loading="lazy" className="h-12 w-20 object-cover" />
              <span className="block px-1 py-0.5 text-[10px] text-slate-300 group-hover:text-cyan-200">{frame.timestamp}s</span>
            </button>
          ))}
        </div>
      </div>

      {metadata ? (
        <div className="overflow-hidden rounded-2xl border border-white/10">
          <table className="w-full text-left text-sm">
            <tbody>
              {Object.entries(metadata).map(([key, value]) => (
                <tr key={key} className="border-t border-white/10 first:border-t-0">
                  <th className="bg-white/5 px-3 py-2 font-medium capitalize text-slate-300">{key}</th>
                  <td className="px-3 py-2 text-slate-200">{typeof value === 'object' ? JSON.stringify(value) : String(value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
