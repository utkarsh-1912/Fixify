'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { findTruncatedLogs } from '@/lib/logCache';

// Tools that analyse the log copy saved by the main page.
const LOG_TOOLS = ['/latency', '/security-auditor', '/correlation', '/flowchart', '/missing-fills', '/log-sanitizer'];
const EVENTS = ['storage', 'focus', 'fixify-workspace-update'];

export default function TruncationNotice() {
  const pathname = usePathname();
  const [names, setNames] = useState([]);
  const applies = LOG_TOOLS.includes(pathname);

  useEffect(() => {
    if (!applies) return;
    const check = () => setNames(findTruncatedLogs(localStorage));
    check();
    EVENTS.forEach((e) => window.addEventListener(e, check));
    return () => EVENTS.forEach((e) => window.removeEventListener(e, check));
  }, [applies, pathname]);

  if (!applies || names.length === 0) return null;
  return (
    <div role="alert" className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-[var(--foreground)]">
      <strong>Saved log is incomplete.</strong> Only the first part of {names.join(', ')} fits in browser storage, so
      results based on it are partial. Load the original file directly in this tool to analyse all of it.
    </div>
  );
}
