'use client';

import { AnalysisResult } from '@/lib/types';

interface DocumentExtractionViewProps {
  result: AnalysisResult;
}

export function DocumentExtractionView({ result }: DocumentExtractionViewProps) {
  return (
    <section className="space-y-4 rounded-3xl border border-white/10 bg-white/5 p-4">
      <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-3 text-sm text-slate-200">
        {result.text || 'No extracted text available'}
      </div>

      {result.tables?.length ? result.tables.map((table, index) => (
        <div key={`${index}-${table.headers.join('-')}`} className="overflow-hidden rounded-2xl border border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/5 text-slate-300">
              <tr>
                {table.headers.map((header) => <th key={header} className="px-3 py-2 font-medium">{header}</th>)}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-t border-white/10">
                  {row.map((cell) => <td key={cell} className="px-3 py-2 text-slate-200">{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )) : null}
    </section>
  );
}
