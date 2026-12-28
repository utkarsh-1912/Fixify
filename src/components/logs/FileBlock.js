import { useState } from 'react';
import { ChevronDown, Download } from 'lucide-react';

/** One file in the list: a heading that folds it, and its own messages. Folding keeps its page and its place. */
export default function FileBlock({ name, title = name, count, open, onToggle, onDownload, children }) {
  const [seen, setSeen] = useState(open);
  if (open && !seen) setSeen(true);
  return (
    <section aria-label={title} data-open={open || undefined} className="fx-file border-b border-[var(--border)] last:border-b-0">
      <div className="flex shrink-0 items-center gap-2 bg-[var(--background)] pr-3 text-sm hover:bg-[var(--card-hover)]">
        <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-2 pl-3 text-left">
          <ChevronDown className={`h-4 w-4 shrink-0 text-[var(--text-muted)] ${open ? '' : '-rotate-90'}`} aria-hidden="true" />
          <span className="truncate font-semibold" title={title}>{title}</span>
          <span className="text-xs tabular-nums text-[var(--text-muted)]">{count.toLocaleString('en-US')}</span>
        </button>
        <button type="button" onClick={onDownload} className="fx-icon-btn" title="Download this sorted log" aria-label={`Download ${name}`}><Download aria-hidden="true" /></button>
      </div>
      {seen && <div hidden={!open} className={open ? 'fx-file-body' : ''}>{children}</div>}
    </section>
  );
}
