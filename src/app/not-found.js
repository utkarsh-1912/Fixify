'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Home, Undo2 } from 'lucide-react';
import StatusPage from '@/components/StatusPage';
import { suggestTools } from '@/lib/tools';

export default function NotFound() {
  // The page is built once for every address, so the address is only known in the browser.
  const [path, setPath] = useState('');
  useEffect(() => setPath(window.location.pathname), []);
  const tools = suggestTools(path);

  return (
    <StatusPage
      code="404" title="There is no page here"
      fields={[{ tag: 35, val: 'j' }, { tag: 49, val: 'FIXIFY' }, { tag: 56, val: 'YOU' }, { tag: 372, val: 'GET' }, { tag: 380, val: '2' }, { tag: 58, val: `Unknown page ${path.slice(0, 80)}`.trim() }]}
      actions={<>
        <Link href="/" className="fx-btn-primary"><Home className="h-4 w-4" aria-hidden="true" /> Open Logs</Link>
        <button type="button" onClick={() => window.history.back()} className="fx-btn-secondary"><Undo2 className="h-4 w-4" aria-hidden="true" /> Go back</button>
      </>}
      footer={(
        <nav aria-label="Suggested tools" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {tools.map(({ href, label, icon: Icon, desc }) => (
            <Link key={href} href={href} className="group rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 hover:bg-[var(--card-hover)]">
              <span className="flex items-center gap-2 text-sm font-semibold"><Icon className="h-4 w-4 shrink-0 text-[var(--primary)]" aria-hidden="true" /><span className="truncate">{label}</span><ArrowRight className="ml-auto h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" /></span>
              <span className="mt-1.5 line-clamp-2 text-xs text-[var(--text-muted)]">{desc}</span>
            </Link>
          ))}
        </nav>
      )}
    >
      {path && <><span className="break-all font-mono text-[var(--foreground)]">{path.slice(0, 120)}</span> doesn’t match any tool. </>}The link may be old or mistyped. One of the tools below may be what you were after.
    </StatusPage>
  );
}
