'use client';

import { useEffect, useRef } from 'react';
import { ChatMessage } from '@/components/ChatMessage';
import { Message } from '@/lib/types';

interface ChatWindowProps {
  messages: Message[];
  mediaLookup?: (mediaId: string) => any;
}

export function ChatWindow({ messages, mediaLookup }: ChatWindowProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const lastContentRef = useRef('');

  // Scroll on new messages or streaming content
  useEffect(() => {
    const lastMsg = messages[messages.length - 1];
    const currentContent = lastMsg?.content ?? '';
    // Only scroll if a new message arrived or content grew
    if (currentContent !== lastContentRef.current) {
      lastContentRef.current = currentContent;
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  });

  return (
    /*
      flex-1 + overflow-y-auto = this div takes all remaining vertical space
      and scrolls internally. min-h-0 is required so flexbox doesn't
      prevent shrinking below content size.
    */
    <div className="flex-1 min-h-0 overflow-y-auto px-4 py-6">
      {messages.length === 0 && (
        <div className="flex h-full min-h-[200px] flex-col items-center justify-center gap-3 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/5">
            <ChatBubbleIcon />
          </div>
          <p className="text-sm text-slate-400">Upload media and ask a question to get started</p>
        </div>
      )}
      <div className="space-y-1">
        {messages.map((message) => (
          <ChatMessage key={message.id} message={message} mediaLookup={mediaLookup} />
        ))}
      </div>
      <div ref={bottomRef} className="h-1" />
    </div>
  );
}

function ChatBubbleIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-6 w-6 text-slate-500">
      <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H8.25m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0H12m4.125 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 0 1-2.555-.337A5.972 5.972 0 0 1 5.41 20.97a5.969 5.969 0 0 1-.474-.065 4.48 4.48 0 0 0 .978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25Z" />
    </svg>
  );
}