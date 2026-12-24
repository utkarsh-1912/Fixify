import { useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { ChevronDown, ChevronRight, FileText, Upload } from 'lucide-react';
import LogTextarea from '@/components/LogTextarea';
import SohVisualizer from '@/components/SohVisualizer';

const MAX_FILE_MB = 100;
const firstLine = (text) => text.slice(0, 20_000).split('\n')[0];

function PayloadPreview({ text, delimiter }) {
  const [open, setOpen] = useState(false);
  const Icon = open ? ChevronDown : ChevronRight;
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--card)]">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full cursor-pointer items-center gap-1.5 px-3.5 py-2.5 text-left text-[10px] font-bold text-[var(--text-muted)]">
        <Icon className="h-3 w-3" /> Payload preview (first line)
      </button>
      {open && <div className="select-all px-3.5 pb-3"><SohVisualizer content={firstLine(text)} delimiter={delimiter} /></div>}
    </div>
  );
}

async function readText(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const utf16 = { '255,254': 'utf-16le', '254,255': 'utf-16be' }[bytes.slice(0, 2).join()];
  if (!utf16 && bytes.subarray(0, 8000).includes(0)) throw new Error('it is not a text file');
  return new TextDecoder(utf16).decode(bytes);
}

/** One side of a comparison: pasted text, or (with `source`) any text file. */
export default function LogInput({ label, value, onChange, placeholder, delimiter, source, onSource, sharedLog, fileName }) {
  const { getRootProps, getInputProps } = useDropzone({
    multiple: false,
    onDrop: ([file]) => {
      if (!file) return;
      if (file.size > MAX_FILE_MB * 1024 * 1024) {
        alert(`"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(0)} MB; the limit is ${MAX_FILE_MB} MB.`);
        return;
      }
      readText(file).then((text) => onChange(text, file.name), (e) => alert(`Could not read "${file.name}": ${e.message}.`));
    },
  });

  return (
    <section aria-label={label} className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="fx-section-label">{label}</h2>
        <div className="flex items-center gap-2">
          {sharedLog?.lines > 0 && (
            <button type="button" onClick={() => onChange(sharedLog.text, 'Loaded log')} title={`Use the log loaded in Logs Processor (${sharedLog.lines.toLocaleString('en-US')} lines)`} className="fx-btn-secondary px-2.5 py-1.5 text-[11px]">
              <FileText className="h-3.5 w-3.5" /> Use loaded log
            </button>
          )}
          {source && (
            <div className="fx-tab-group">
              {['file', 'paste'].map((s) => (
                <button key={s} type="button" aria-pressed={source === s} onClick={() => onSource(s)} className={`fx-tab capitalize${source === s ? ' active' : ''}`}>{s}</button>
              ))}
            </div>
          )}
        </div>
      </div>
      {source === 'file' ? (
        <div {...getRootProps()} className={`flex min-h-44 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-4 text-center ${value ? 'border-[var(--primary)] bg-[var(--primary-faint)]' : 'border-[var(--border)] bg-[var(--background)]'}`}>
          <input {...getInputProps()} />
          <Upload className={`h-8 w-8 ${value ? 'text-[var(--primary)]' : 'text-[var(--text-muted)]'}`} />
          <p className="text-xs font-semibold">{value ? fileName || 'File loaded' : 'Drop a file or click to select'}</p>
          <p className="text-[10px] text-[var(--text-muted)]">{value ? 'Drop another to replace it' : 'Any text file: FIX, XML, JSON, CSV, config, code'}</p>
          {value && <p className="font-mono text-[10px] text-[var(--text-muted)]">{firstLine(value).slice(0, 50)}…</p>}
        </div>
      ) : (
        <LogTextarea value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} className="fx-input h-44 w-full resize-none rounded-xl p-4" />
      )}
      {!source && value.trim() && <PayloadPreview text={value} delimiter={delimiter} />}
    </section>
  );
}
