import { Info } from 'lucide-react';

/** The heading of every tool: icon, name, one-line description, and an optional help button. */
export default function PageTitle({ icon: Icon, title, description, onInfo, extra, className = '' }) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <h1 className="flex flex-wrap items-center gap-2.5 text-2xl font-bold tracking-tight text-[var(--foreground)]">
        {Icon && (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--primary-border)] bg-[var(--primary-faint)]">
            <Icon className="h-5 w-5 text-[var(--primary)]" aria-hidden="true" />
          </span>
        )}
        <span>{title}</span>
        {onInfo && (
          <button type="button" onClick={onInfo} title={`About ${title}`} aria-label={`About ${title}`} className="cursor-pointer rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--foreground)]">
            <Info className="h-4 w-4" />
          </button>
        )}
        {extra}
      </h1>
      {description && <p className="text-sm text-[var(--text-muted)]">{description}</p>}
    </div>
  );
}
