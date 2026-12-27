'use client';

import { copyText } from '@/lib/copyText';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, Home, RotateCcw } from 'lucide-react';
import StatusPage from '@/components/StatusPage';

export default function ErrorPage({ error, retry }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => { console.error('This page crashed:', error); }, [error]);

  const message = error?.message || 'Unknown error';
  const details = [`${error?.name || 'Error'}: ${message}`, error?.digest && `Reference: ${error.digest}`, error?.stack].filter(Boolean).join('\n');
  const copy = async () => {
    try {
      await copyText(details);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* the details can still be selected by hand */ }
  };

  return (
    <StatusPage
      code="500" title="This page stopped working"
      fields={[{ tag: 35, val: 'j' }, { tag: 49, val: 'FIXIFY' }, { tag: 56, val: 'YOU' }, { tag: 380, val: '4' }, { tag: 58, val: message.replace(/\s+/g, ' ').slice(0, 160) }]}
      actions={<>
        <button type="button" onClick={() => retry()} className="fx-btn-primary"><RotateCcw className="h-4 w-4" aria-hidden="true" /> Try again</button>
        <Link href="/" className="fx-btn-secondary"><Home className="h-4 w-4" aria-hidden="true" /> Open Logs</Link>
      </>}
      footer={(
        <details className="rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 py-4 text-sm">
          <summary className="cursor-pointer font-medium">Technical details</summary>
          <pre className="mt-3 max-h-64 overflow-auto rounded-xl bg-[var(--background)] p-3 text-xs text-[var(--text-muted)]">{details}</pre>
          <button type="button" onClick={copy} className="fx-btn-secondary fx-btn-sm mt-3">{copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />} {copied ? 'Copied' : 'Copy details'}</button>
        </details>
      )}
    >
      Something in this tool failed. Your saved logs, tasks and settings are kept in this browser. If trying again doesn’t help, reload the page or load a smaller file.
    </StatusPage>
  );
}
