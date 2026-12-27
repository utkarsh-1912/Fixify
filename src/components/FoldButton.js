import { ChevronDown } from 'lucide-react';

/** A section title that folds the section away. */
export default function FoldButton({ closed, onClick, children }) {
  return (
    <button type="button" aria-expanded={!closed} onClick={onClick} className="flex max-w-full cursor-pointer items-center gap-1.5 rounded-md text-left">
      <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform ${closed ? '-rotate-90' : ''}`} aria-hidden="true" />
      <span className="flex min-w-0 items-center gap-2 truncate">{children}</span>
    </button>
  );
}
