import { Info } from 'lucide-react';

/** The heading of every tool: icon, name, one-line description, and an optional help button. `compact` puts it on one line. */
export default function PageTitle({ icon: Icon, title, description, onInfo, extra, compact = false, className = '' }) {
  return (
    <div className={`${compact ? 'flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1' : 'space-y-1.5'} ${className}`}>
      <h1 className={`flex flex-wrap items-center font-bold tracking-tight text-[var(--foreground)] ${compact ? 'gap-2 text-base' : 'gap-2.5 text-2xl'}`}>
        {Icon && (
          <span className={`flex shrink-0 items-center justify-center border border-[var(--primary-border)] bg-[var(--primary-faint)] ${compact ? 'h-7 w-7 rounded-lg' : 'h-9 w-9 rounded-xl'}`}>
            <Icon className={`${compact ? 'h-4 w-4' : 'h-5 w-5'} text-[var(--primary)]`} aria-hidden="true" />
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
      {description && <p className={`text-[var(--text-muted)] ${compact ? 'min-w-0 flex-1 basis-64 text-xs lg:truncate' : 'text-sm'}`} title={compact && typeof description === 'string' ? description : undefined}>{description}</p>}
    </div>
  );
}
