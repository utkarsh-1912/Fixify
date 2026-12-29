import { Info } from 'lucide-react';

/** The heading of every tool: icon, name, one-line description, and an optional help button. `compact` puts it on one line. */
export default function PageTitle({ icon: Icon, title, description, onInfo, extra, compact = false, className = '' }) {
  return (
    <div className={`${compact ? 'flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1' : 'space-y-1.5'} ${className}`}>
      <h1 className={`flex flex-wrap items-center font-bold tracking-tight text-[var(--foreground)] ${compact ? 'gap-2.5 text-xl' : 'gap-2.5 text-2xl'}`}>
        {Icon && (
          <Icon className={`${compact ? 'h-[1.375rem] w-[1.375rem]' : 'h-7 w-7'} shrink-0 text-[var(--primary)]`} aria-hidden="true" />
        )}
        <span>{title}</span>
        {onInfo && (
          <button type="button" onClick={onInfo} title={`About ${title}`} aria-label={`About ${title}`} className="fx-icon-btn">
            <Info className="h-4 w-4" />
          </button>
        )}
        {extra}
      </h1>
      {description && <p className={`text-[var(--text-muted)] ${compact ? 'min-w-0 flex-1 basis-64 text-sm lg:truncate' : 'text-sm'}`} title={compact && typeof description === 'string' ? description : undefined}>{description}</p>}
    </div>
  );
}
