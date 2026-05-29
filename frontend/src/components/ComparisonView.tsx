'use client';

import Image from 'next/image';

interface ComparisonViewProps {
  images: Array<{ id: string; src: string; alt: string }>;
  text?: string;
}

export function ComparisonView({ images, text }: ComparisonViewProps) {
  return (
    <section className="space-y-4 rounded-3xl border border-white/10 bg-white/5 p-4">
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        {images.map((image) => (
          <div key={image.id} className="overflow-hidden rounded-2xl border border-white/10 bg-slate-950/70">
            <Image src={image.src} alt={image.alt} width={280} height={200} loading="lazy" className="h-40 w-full object-cover" />
            <div className="px-3 py-2 text-xs text-slate-300">{image.alt}</div>
          </div>
        ))}
      </div>

      {text ? <p className="rounded-2xl border border-white/10 bg-slate-950/60 p-3 text-sm text-slate-200">{text}</p> : null}
    </section>
  );
}
