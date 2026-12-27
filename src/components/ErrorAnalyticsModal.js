'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Copy, Eye } from 'lucide-react';
import Dialog from './Dialog';
import RowPager from './RowPager';
import { copyText } from '@/lib/copyText';

const WORD = { checksum: 'checksum', length: 'bodylength' };

/** Every message with a wrong checksum or a wrong length, with what was expected. */
export default function ErrorAnalyticsModal({ errorType, files, isOpen, onClose, onInspect }) {
  const [copied, setCopied] = useState(null);
  const failed = useMemo(() => files.flatMap((file) => file.parsedLines.flatMap((line, i) => {
    const errors = line.validation && !line.validation.isValid ? line.validation.errors.filter((e) => e.toLowerCase().includes(WORD[errorType])) : [];
    return errors.length ? [{ file: file.name, number: i + 1, line, errors }] : [];
  })), [files, errorType]);
  if (!isOpen || !errorType) return null;

  const copy = (line) => {
    copyText(line.content);
    setCopied(line.id);
    setTimeout(() => setCopied(null), 2000);
  };
  return (
    <Dialog title={errorType === 'checksum' ? 'Checksum errors' : 'Length errors'} subtitle={`${failed.length.toLocaleString('en-US')} failed`} icon={AlertTriangle} size="lg" onClose={onClose}>
      {failed.length === 0 && <p className="text-[var(--text-muted)]">No message has this error.</p>}
      <ul className="divide-y divide-[var(--border)]">
        <RowPager items={failed} pageSize={100}>
          {({ file, number, line, errors }) => (
            <li key={line.id} className="space-y-1 py-2.5 first:pt-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">{line.validation?.msgTypeName || 'Unknown'} (35={line.msgType || '?'})</p>
                  <p className="break-all text-xs text-[var(--text-muted)]">{file}, message {number.toLocaleString('en-US')}, sequence {line.validation?.msgSeqNum || 'unknown'}</p>
                </div>
                <div className="flex shrink-0">
                  <button type="button" onClick={() => copy(line)} className="fx-icon-btn" title="Copy message" aria-label="Copy message">{copied === line.id ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</button>
                  <button type="button" onClick={() => onInspect(line)} className="fx-icon-btn" title="Inspect" aria-label="Inspect"><Eye aria-hidden="true" /></button>
                </div>
              </div>
              {errors.map((e, i) => <p key={i} className="break-words text-xs text-bad">{e}</p>)}
              <p className="line-clamp-2 break-all font-mono text-xs text-[var(--text-muted)]" title={line.content}>{line.content}</p>
            </li>
          )}
        </RowPager>
      </ul>
    </Dialog>
  );
}
