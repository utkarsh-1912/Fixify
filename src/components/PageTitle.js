import { Info } from 'lucide-react';

/** The heading of every tool: icon, name, one-line description, and an optional help button. `compact` puts it on one line. */
export default function PageTitle({ icon: Icon, title, description, onInfo, extra, compact = false, className = '' }) {
  return (
    <div className={`${compact ? 'flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1' : 'space-y-1.5'} ${className}`}>
      <h1 className={`flex flex-wrap items-center font-bold tracking-tight text-[var(--foreground)] ${compact ? 'gap-3 text-xl' : 'gap-2.5 text-2xl'}`}>
        {Icon && (
          <span className={`flex shrink-0 items-center justify-center border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-raised)] ${compact ? 'h-10 w-10 rounded-xl' : 'h-12 w-12 rounded-xl'}`}>
            <Icon className={`${compact ? 'h-5 w-5' : 'h-6 w-6'} text-[var(--primary)]`} aria-hidden="true" />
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
      {description && <p className={`text-[var(--text-muted)] ${compact ? 'min-w-0 flex-1 basis-64 text-sm lg:truncate' : 'text-sm'}`} title={compact && typeof description === 'string' ? description : undefined}>{description}</p>}
    </div>
  );
}
