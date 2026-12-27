'use client';

import { copyText } from '@/lib/copyText';
import { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { validateFIXMessage } from '@/lib/fixParser';

/** One FIX message for a details pane: its fields with their names and meanings, then (unless raw is false) the raw text. */
export default function MessageDetails({ text, delimiter, raw = true }) {
  const [copied, setCopied] = useState('');
  const message = useMemo(() => validateFIXMessage(text, delimiter), [text, delimiter]);
  const copy = async () => {
    await copyText(text);
    setCopied(text);
  };
  return (
    <>
      <section aria-label="Fields" className="overflow-x-auto !p-0">
        <table className="fx-table fx-table-compact">
          <thead className="sticky top-0"><tr><th>Tag</th><th>Field</th><th>Value</th></tr></thead>
          <tbody>
            {(message?.tagList || []).map((f, i) => (
              <tr key={i}>
                <td className="font-semibold text-[var(--primary)]">{f.tag}</td>
                <td>{f.name}</td>
                <td className="break-all text-[var(--foreground)]">
                  {f.val}
                  {f.meaning !== f.val && <span className="block text-[var(--text-muted)]">{f.meaning}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {raw && <section aria-label="Raw message" className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold">Raw message</h3>
          <button type="button" onClick={copy} className="fx-btn-secondary">
            {copied === text ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied === text ? 'Copied' : 'Copy'}
          </button>
        </div>
        <p className="break-all font-mono text-xs leading-relaxed text-[var(--text-muted)]">{text}</p>
      </section>}
    </>
  );
}
