import { FileText, UploadCloud } from 'lucide-react';
import Tabs from './Tabs';

export const FILE_OR_PASTE = [
  { id: 'file', label: 'File', icon: UploadCloud },
  { id: 'paste', label: 'Paste', icon: FileText },
];

/** The box a tool is loaded from: a File / Paste switch, the box's buttons (`actions`), and the input itself. */
export default function SourceBox({ label, title, mode, onMode, disabled, actions, children }) {
  return (
    <section aria-label={label} className="min-w-0 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-card)]">
      <div className="fx-head flex min-h-10 flex-wrap items-center justify-between gap-2 px-2.5 pb-1 pt-1.5">
        <div className="flex flex-wrap items-center gap-3">
          {title && <h2 className="text-sm font-semibold tracking-tight">{title}</h2>}
          {onMode && <Tabs label={`${label} source`} options={FILE_OR_PASTE} value={mode} onChange={onMode} disabled={disabled} />}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      <div className="fx-body space-y-3 px-2.5 pb-2.5 pt-1">{children}</div>
    </section>
  );
}

/** The same box once something is loaded: one line, so the results get the screen. */
export function SourceSummary({ label, name, detail, onChange, disabled, children }) {
  return (
    <section aria-label={label} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm">
      <FileText className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
      <span className="min-w-0 truncate font-semibold" title={name}>{name}</span>
      <span role="status" className="text-xs text-[var(--text-muted)]">{detail}</span>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {children}
        <button type="button" disabled={disabled} onClick={onChange} className="fx-btn-secondary">Change</button>
      </div>
    </section>
  );
}
