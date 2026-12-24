'use client';

import { useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { FileText, UploadCloud } from 'lucide-react';
import LogTextarea from './LogTextarea';
import SohVisualizer from './SohVisualizer';
import Tabs from './Tabs';
import { readTextFile } from '@/lib/readTextFile';
import { useSharedLog } from '@/lib/useSharedLog';

const MODES = [
  { id: 'file', label: 'File', icon: UploadCloud },
  { id: 'paste', label: 'Paste', icon: FileText },
];
const previewLines = (text) => text.slice(0, 50_000).split('\n').filter((l) => l.includes('8=FIX')).slice(0, 3);

/**
 * Where every tool gets its log: a file, pasted text, the log already loaded in Logs Processor, or a sample.
 * `log` is null or { text, name }; once set, the box shrinks to one line. onLoad(text, name) sets it.
 */
export default function LogSource({ log, detail, onLoad, sample, busy = false, action = 'Analyze', placeholder, extensions = ['.txt', '.log', '.fix'] }) {
  const [mode, setMode] = useState('file');
  const [draft, setDraft] = useState('');
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState('');
  const sharedLog = useSharedLog();

  const load = (text, name) => {
    setError('');
    setDraft('');
    setChanging(false);
    onLoad(text, name);
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    multiple: false,
    disabled: busy,
    accept: { 'text/plain': extensions },
    onDrop: ([file], [rejected]) => {
      if (!file) return rejected && setError(`"${rejected.file.name}" is not supported. Use ${extensions.join(', ')}.`);
      readTextFile(file).then(
        (text) => (text.trim() ? load(text, file.name) : setError(`"${file.name}" is empty.`)),
        (e) => setError(e.message)
      );
    },
  });

  if (log && !changing) {
    return (
      <section aria-label="Log" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-5 py-3 text-sm">
        <FileText className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        <span className="min-w-0 truncate font-semibold">{log.name}</span>
        <span role="status" className="text-xs text-[var(--text-muted)]">{busy ? 'Analyzing…' : detail}</span>
        <button type="button" disabled={busy} onClick={() => { setDraft(log.text); setChanging(true); }} className="fx-btn-secondary ml-auto">Change</button>
      </section>
    );
  }

  const preview = mode === 'paste' ? previewLines(draft) : [];
  return (
    <section aria-label="Log" className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)]">
      <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-2.5">
        <Tabs label="Log source" options={MODES} value={mode} onChange={setMode} disabled={busy} />
        <div className="flex flex-wrap items-center gap-2">
          {sharedLog.lines > 0 && (
            <button type="button" disabled={busy} onClick={() => load(sharedLog.text, 'Loaded log')} title={`The log loaded in Logs Processor (${sharedLog.lines.toLocaleString('en-US')} lines)`} className="fx-btn-primary">
              Use loaded log
            </button>
          )}
          {sample && <button type="button" disabled={busy} onClick={() => load(sample, 'Sample log')} className="fx-btn-secondary">Load sample</button>}
          {log && <button type="button" onClick={() => { setChanging(false); setError(''); }} className="fx-btn-secondary">Cancel</button>}
        </div>
      </div>

      <div className="space-y-3 p-5">
        {mode === 'file' ? (
          <div
            {...getRootProps()}
            className={`flex min-h-64 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center ${isDragActive ? 'border-[var(--primary)] bg-[var(--primary-faint)]' : 'border-[var(--border)] bg-[var(--background)]'}`}
          >
            <input {...getInputProps()} aria-label="Log file" />
            <UploadCloud className="h-9 w-9 text-[var(--text-muted)]" aria-hidden="true" />
            <p className="text-sm font-semibold">Drop a log here, or click to choose one</p>
            <p className="text-xs text-[var(--text-muted)]">{extensions.join(', ')}, up to 100 MB</p>
          </div>
        ) : (
          <>
            <LogTextarea value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} aria-label="Pasted log" className="fx-input block h-64 w-full resize-y !p-4" />
            {preview.length > 0 && (
              <details className="rounded-xl border border-[var(--border)] px-4 py-2.5 text-xs">
                <summary className="cursor-pointer text-[var(--text-muted)]">Preview the first messages</summary>
                <div className="max-h-48 space-y-2 overflow-y-auto pt-2.5">
                  {preview.map((line, i) => <SohVisualizer key={i} content={line} />)}
                </div>
              </details>
            )}
            <button type="button" disabled={busy || !draft.trim()} onClick={() => load(draft, 'Pasted log')} className="fx-btn-primary">{action}</button>
          </>
        )}
        {error && <p role="alert" className="text-xs text-[var(--bad)]">{error}</p>}
      </div>
    </section>
  );
}
