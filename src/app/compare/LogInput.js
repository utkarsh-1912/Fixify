import { useState } from 'react';
import { ChevronDown, ChevronRight, FileText } from 'lucide-react';
import DropArea from '@/components/DropArea';
import LogTextarea from '@/components/LogTextarea';
import SohVisualizer from '@/components/SohVisualizer';
import SourceBox from '@/components/SourceBox';
import { readTextFile } from '@/lib/readTextFile';

const firstLine = (text) => text.slice(0, 20_000).split('\n')[0];

function PayloadPreview({ text, delimiter }) {
  const [open, setOpen] = useState(false);
  const Icon = open ? ChevronDown : ChevronRight;
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--card)]">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full cursor-pointer items-center gap-1.5 px-2.5 py-2 text-left text-xs font-bold text-[var(--text-muted)]">
        <Icon className="h-3 w-3" /> Payload preview (first line)
      </button>
      {open && <div className="select-all px-2.5 pb-2.5"><SohVisualizer content={firstLine(text)} delimiter={delimiter} /></div>}
    </div>
  );
}

/** One side of a comparison: pasted text, or (with `source`) any text file. */
export default function LogInput({ label, value, onChange, placeholder, delimiter, source, onSource, sharedLog, fileName }) {
  return (
    <SourceBox
      label={label}
      title={label}
      mode={source}
      onMode={source && onSource}
      actions={sharedLog?.lines > 0 && (
        <button type="button" onClick={() => onChange(sharedLog.text, 'Loaded log')} title={`Use the log loaded in Logs Processor (${sharedLog.lines.toLocaleString('en-US')} lines)`} className="fx-btn-secondary">
          <FileText className="h-3.5 w-3.5" /> Use loaded log
        </button>
      )}
    >
      {source === 'file' ? (
        <DropArea
          label={`${label} upload`}
          title={value ? fileName || 'File loaded' : 'Drop a file here, or click to choose one'}
          hint={value ? 'Drop another to replace it' : 'Any text file: FIX, XML, JSON, CSV, config, code'}
          className="min-h-44"
          onFiles={async ([file]) => onChange(await readTextFile(file), file.name)}
        />
      ) : (
        <LogTextarea value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} className="fx-input block h-28 w-full sm:h-36 resize-none !p-3" />
      )}
      {!source && value.trim() && <PayloadPreview text={value} delimiter={delimiter} />}
    </SourceBox>
  );
}
