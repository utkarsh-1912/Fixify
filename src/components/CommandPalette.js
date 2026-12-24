'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronRight, Search } from 'lucide-react';
import Overlay from './Overlay';
import { TOOLS } from '@/lib/tools';
import { rankTools } from '@/lib/toolSearch';

function readVisits() {
  try {
    return JSON.parse(localStorage.getItem('fixify-page-visits')) || {};
  } catch {
    return {};
  }
}

/** Search over every tool, most used first (Ctrl+K). */
export default function CommandPalette({ onClose }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const pathname = usePathname();
  const router = useRouter();
  const [context] = useState(() => ({ visits: readVisits(), pathname, now: Date.now() }));
  const results = useMemo(() => rankTools(TOOLS, query, context), [query, context]);

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      if (results.length) setIndex((i) => (i + step + results.length) % results.length);
    } else if (e.key === 'Enter' && results[index]) {
      e.preventDefault();
      router.push(results[index].href);
      onClose();
    }
  };

  return (
    <Overlay label="Search tools" onClose={onClose} className="flex items-start justify-center bg-black/60 p-4 pt-[15vh] backdrop-blur-sm">
      <div className="flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-2xl">
        <div className="flex items-center gap-3 border-b border-[var(--border)] p-4">
          <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          <input
            type="text"
            placeholder="Search tools and pages... (e.g. logs, compare, chat)"
            aria-label="Search tools"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setIndex(0); }}
            onKeyDown={onKeyDown}
            className="w-full bg-transparent text-sm font-medium outline-none"
          />
          <button type="button" onClick={onClose} className="shrink-0 cursor-pointer rounded border border-[var(--border)] px-2 py-1 font-mono text-[10px] text-[var(--text-muted)]">ESC</button>
        </div>
        <div className="space-y-1 overflow-y-auto p-2">
          {results.length === 0 && <p className="p-8 text-center text-xs italic text-[var(--text-muted)]">No matching pages or tools found.</p>}
          {results.map((tool, i) => {
            const active = i === index;
            return (
              <Link
                key={tool.href}
                href={tool.href}
                onClick={onClose}
                onMouseEnter={() => setIndex(i)}
                className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-xs ${active ? 'border-[var(--primary-border)] bg-[var(--primary-faint)]' : 'border-transparent'}`}
              >
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] ${active ? 'bg-[var(--primary)] text-[var(--background)]' : 'bg-[var(--background)] text-[var(--text-muted)]'}`}>
                  <tool.icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 font-bold text-[var(--foreground)]">
                    {tool.label}
                    {tool.href === pathname && <span className="badge-success">current</span>}
                  </span>
                  <span className="block text-[10px] text-[var(--text-muted)]">{tool.desc}</span>
                </span>
                {active && <ChevronRight className="h-4 w-4 text-[var(--primary)]" />}
              </Link>
            );
          })}
        </div>
        <div className="flex justify-between border-t border-[var(--border)] bg-[var(--background)] p-3 text-[10px] text-[var(--text-muted)]">
          <span>↑↓ to move, Enter to open</span>
          <span>Ctrl+K opens this anywhere</span>
        </div>
      </div>
    </Overlay>
  );
}
