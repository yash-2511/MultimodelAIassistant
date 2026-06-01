'use client';

import { ReactNode, useState } from 'react';

interface AppShellProps {
  sidebar: ReactNode;
  topbar: ReactNode;
  children: ReactNode;
}

export function AppShell({ sidebar, topbar, children }: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(true);

  return (
    <div className="flex h-screen overflow-hidden bg-[radial-gradient(circle_at_top,_rgba(56,189,248,0.18),_transparent_42%),linear-gradient(180deg,#08111f_0%,#0f172a_100%)] text-slate-100">

      {/* Sidebar */}
      <aside
        className={`
          flex-shrink-0 flex flex-col
          border-r border-white/10 bg-slate-950/90 backdrop-blur-xl
          transition-all duration-200 ease-in-out overflow-hidden
          ${sidebarOpen ? 'w-[240px]' : 'w-0'}
        `}
      >
        <div className="flex h-full min-h-0 w-[240px] flex-col overflow-y-auto">
          {sidebar}
        </div>
      </aside>

      {/* Right panel */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="shrink-0 border-b border-white/10 bg-slate-950/75 backdrop-blur-xl">
          <div className="flex items-center gap-3 px-4 py-3">
            {/* Hamburger button — always visible */}
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-slate-100 transition shrink-0"
              aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
            >
              {sidebarOpen ? <XIcon /> : <HamburgerIcon />}
            </button>
            <div className="min-w-0 flex-1">{topbar}</div>
          </div>
        </header>

        <main className="flex min-h-0 flex-1 overflow-hidden">
          {children}
        </main>
      </div>
    </div>
  );
}

function HamburgerIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
    </svg>
  );
}
