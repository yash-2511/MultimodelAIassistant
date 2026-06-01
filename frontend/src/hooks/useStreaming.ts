import { useEffect, useRef, useState } from 'react';
import { openChatStream } from '@/lib/api';
import { useToast } from '@/context/ToastContext';

// Characters per second target — tweak to taste (Claude-like feel: ~40–60 cps)
const CHARS_PER_SECOND = 48;
// How often the drain timer fires (ms). Smaller = smoother cursor, higher CPU.
const DRAIN_INTERVAL_MS = 16;
// Characters to drain per tick derived from rate above
const CHARS_PER_TICK = Math.max(1, Math.round((CHARS_PER_SECOND * DRAIN_INTERVAL_MS) / 1000));

export function useStreaming(conversationId: string | null) {
  const { showToast } = useToast();
  const [streamedText, setStreamedText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const sourceRef = useRef<EventSource | null>(null);
  const displayedRef = useRef('');       // what has been rendered so far
  const bufferRef = useRef('');          // raw chars received but not yet shown
  const drainTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onTokenRef = useRef<((t: string) => void) | undefined>(undefined);
  const onDoneRef = useRef<((c: string) => void) | undefined>(undefined);
  const onErrorRef = useRef<((m: string) => void) | undefined>(undefined);
  const doneSignalRef = useRef(false);   // backend sent 'done', drain then finish
  const completedRef = useRef(false);    // full cycle done — ignore late onerror

  useEffect(() => {
    return () => {
      sourceRef.current?.close();
      if (drainTimerRef.current) clearInterval(drainTimerRef.current);
    };
  }, []);

  function startDrainTimer() {
    if (drainTimerRef.current) return;
    drainTimerRef.current = setInterval(() => {
      if (!bufferRef.current) {
        // Nothing left to drain
        if (doneSignalRef.current) {
          // Backend finished and buffer is empty — finalize
          clearInterval(drainTimerRef.current!);
          drainTimerRef.current = null;
          doneSignalRef.current = false;
          completedRef.current = true;
          setIsStreaming(false);
          sourceRef.current?.close();
          onDoneRef.current?.(displayedRef.current);
        }
        return;
      }

      // Drain up to CHARS_PER_TICK characters
      const chunk = bufferRef.current.slice(0, CHARS_PER_TICK);
      bufferRef.current = bufferRef.current.slice(CHARS_PER_TICK);
      displayedRef.current += chunk;

      setStreamedText(displayedRef.current);
      onTokenRef.current?.(chunk);
    }, DRAIN_INTERVAL_MS);
  }

  function start(
    onToken?: (token: string) => void,
    onDone?: (content: string) => void,
    onError?: (message: string) => void
  ) {
    if (!conversationId) return null;

    // Reset
    sourceRef.current?.close();
    if (drainTimerRef.current) { clearInterval(drainTimerRef.current); drainTimerRef.current = null; }

    displayedRef.current = '';
    bufferRef.current = '';
    doneSignalRef.current = false;
    completedRef.current = false;
    onTokenRef.current = onToken;
    onDoneRef.current = onDone;
    onErrorRef.current = onError;

    setStreamedText('');
    setIsStreaming(true);

    const source = openChatStream(conversationId, (event) => {
      if (event.type === 'token' && event.content) {
        // Push raw content into buffer; drain timer releases it at controlled pace
        bufferRef.current += event.content;
        startDrainTimer();
      }

      if (event.type === 'done') {
        // Signal that backend is done; drain timer will finalize once buffer empties
        doneSignalRef.current = true;
        startDrainTimer(); // ensure timer is running even if last event had no token
      }

      if (event.type === 'error') {
        // Ignore error events that arrive after the stream already completed
        // (EventSource fires onerror when the server closes the connection).
        if (completedRef.current) return;
        if (drainTimerRef.current) { clearInterval(drainTimerRef.current); drainTimerRef.current = null; }
        setIsStreaming(false);
        source.close();
        showToast(event.content || 'Streaming error', 'error');
        onError?.(event.content || 'Streaming error');
      }
    });

    sourceRef.current = source;
    return source;
  }

  function stop() {
    sourceRef.current?.close();
    sourceRef.current = null;
    if (drainTimerRef.current) { clearInterval(drainTimerRef.current); drainTimerRef.current = null; }
    setIsStreaming(false);
  }

  return { streamedText, isStreaming, start, stop, setStreamedText };
}