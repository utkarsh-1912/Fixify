'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { LOG_SAVED_EVENT, loadSharedLog } from '@/lib/sharedLog';

// Tools that analyse the log saved by the main page. (Flowchart only ever draws its first messages.)
const LOG_TOOLS = ['/latency', '/security-auditor', '/correlation', '/missing-fills', '/log-sanitizer'];
const EVENTS = ['storage', 'focus', 'fixify-workspace-update', LOG_SAVED_EVENT];

export default function TruncationNotice() {
  const pathname = usePathname();
  const [names, setNames] = useState([]);
  const applies = LOG_TOOLS.includes(pathname);

  useEffect(() => {
    if (!applies) return;
    let active = true;
    const check = async () => {
      const { incomplete } = await loadSharedLog();
      if (active) setNames(incomplete);
    };
    check();
    EVENTS.forEach((e) => window.addEventListener(e, check));
    return () => {
      active = false;
      EVENTS.forEach((e) => window.removeEventListener(e, check));
    };
  }, [applies, pathname]);

  if (!applies || names.length === 0) return null;
  return (
    <div role="alert" className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-[var(--foreground)]">
      <strong>Saved log is incomplete.</strong> Only the first part of {names.join(', ')} fits in browser storage, so
      results based on it are partial. Load the original file directly in this tool to analyse all of it.
    </div>
  );
}
