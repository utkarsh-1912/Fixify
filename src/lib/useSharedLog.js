'use client';

import { useEffect, useState } from 'react';
import { LOG_SAVED_EVENT, loadSharedLog } from './sharedLog';

const EVENTS = ['storage', 'focus', 'fixify-workspace-update', LOG_SAVED_EVENT];
const EMPTY = { text: '', lines: 0, incomplete: [] };

const countLines = (text) => {
  let count = 0;
  for (const line of text.split('\n')) if (line.trim()) count++;
  return count;
};

/** The shared log, kept current across tabs: { text, lines, incomplete }. Empty until mounted. */
export function useSharedLog(enabled = true) {
  const [log, setLog] = useState(EMPTY);
  useEffect(() => {
    if (!enabled) return;
    let latest = 0;
    const refresh = async () => {
      const run = ++latest;
      const next = await loadSharedLog();
      if (run !== latest) return;
      setLog((prev) => (prev.text === next.text && prev.incomplete.join() === next.incomplete.join() ? prev : { ...next, lines: countLines(next.text) }));
    };
    refresh();
    EVENTS.forEach((e) => window.addEventListener(e, refresh));
    return () => {
      latest = -1;
      EVENTS.forEach((e) => window.removeEventListener(e, refresh));
    };
  }, [enabled]);
  return log;
}
