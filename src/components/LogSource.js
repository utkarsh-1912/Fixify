'use client';

import { useState } from 'react';
import DropArea from './DropArea';
import LogTextarea from './LogTextarea';
import SampleButton from './SampleButton';
import MessagePreview from './MessagePreview';
import SourceBox, { SourceSummary } from './SourceBox';
import { readTextFile } from '@/lib/readTextFile';
import { useSharedLog } from '@/lib/useSharedLog';

/**
 * Where a tool gets its log: a file, pasted text, the log already loaded in Logs Processor, or a sample.
 * `log` is null or { text, name }; once set, the box shrinks to one line. onLoad(text, name) sets it.
 */
export default function LogSource({ label = 'Log', title, log, detail, onLoad, sample, busy = false, action = 'Analyze', placeholder, extensions = ['.txt', '.log', '.fix'] }) {
  const [mode, setMode] = useState('file');
  const [draft, setDraft] = useState('');
  const [changing, setChanging] = useState(false);
  const sharedLog = useSharedLog();

  const load = (text, name) => {
    setDraft('');
    setChanging(false);
    onLoad(text, name);
  };

  if (log && !changing) {
    return <SourceSummary label={label} name={log.name} detail={busy ? 'Analyzing…' : detail} disabled={busy} onChange={() => { setDraft(log.text); setChanging(true); }} />;
  }

  return (
    <SourceBox
      label={label}
      title={title}
      mode={mode}
      onMode={setMode}
      disabled={busy}
      actions={
        <>
          {sharedLog.lines > 0 && (
            <button type="button" disabled={busy} onClick={() => load(sharedLog.text, 'Loaded log')} title={`The log loaded in Logs Processor (${sharedLog.lines.toLocaleString('en-US')} lines)`} className="fx-btn-primary">
              Use loaded log
            </button>
          )}
          {sample && <SampleButton disabled={busy} onClick={() => load(sample, 'Sample log')} />}
          {log && <button type="button" onClick={() => setChanging(false)} className="fx-btn-secondary">Cancel</button>}
        </>
      }
    >
      {mode === 'file' ? (
        <DropArea
          label={`${label} file`}
          title="Drop a log here, or click to choose one"
          hint={`${extensions.join(', ')}, up to 100 MB`}
          extensions={extensions}
          disabled={busy}
          onFiles={async ([file]) => {
            const text = await readTextFile(file);
            if (!text.trim()) throw new Error(`"${file.name}" is empty.`);
            load(text, file.name);
          }}
        />
      ) : (
        <>
          <LogTextarea value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} aria-label={`Pasted ${label.toLowerCase()}`} className="fx-input block h-64 w-full resize-none !p-3" />
          <MessagePreview text={draft} />
          <button type="button" disabled={busy || !draft.trim()} onClick={() => load(draft, 'Pasted log')} title={draft.trim() ? undefined : 'Paste a log first'} className="fx-btn-primary">{action}</button>
        </>
      )}
    </SourceBox>
  );
}
