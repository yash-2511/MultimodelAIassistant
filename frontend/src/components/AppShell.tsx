'use client';

import { ReactNode, useState } from 'react';

interface AppShellProps {
  sidebar: ReactNode;
  topbar: ReactNode;
  children: ReactNode;
}

export function AppShell({ sidebar, topbar, children }: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    /* Full viewport height, no overflow — page never scrolls */
    <div className="flex h-screen overflow-hidden bg-[radial-gradient(circle_at_top,_rgba(56,189,248,0.18),_transparent_42%),linear-gradient(180deg,#08111f_0%,#0f172a_100%)] text-slate-100">

      {/* Sidebar — fixed height, internal scroll */}
      <aside
        className={`
          fixed inset-y-0 left-0 z-40 flex w-[240px] flex-col
          border-r border-white/10 bg-slate-950/90 backdrop-blur-xl
          transition-transform duration-200
          md:static md:translate-x-0
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
        `}
      >
        <div className="flex h-full min-h-0 flex-col overflow-y-auto">
          {sidebar}
        </div>
      </aside>

      {/* Right panel — header + main, never overflows */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="shrink-0 border-b border-white/10 bg-slate-950/75 backdrop-blur-xl">
          <div className="flex items-center gap-3 px-4 py-3">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm font-medium text-slate-100 md:hidden"
            >
              Menu
            </button>
            <div className="min-w-0 flex-1">{topbar}</div>
          </div>
        </header>

        {/* main fills remaining height exactly — children must handle their own scroll */}
        <main className="flex min-h-0 flex-1 overflow-hidden">
          {children}
        </main>
      </div>

      {sidebarOpen && (
        <button
          type="button"
          aria-label="Close sidebar"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-slate-950/60 md:hidden"
        />
      )}
    </div>
  );
}