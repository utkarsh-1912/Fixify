/** A titled card. `flush` lets a table reach the edges. */
export default function Panel({ icon: Icon, title, actions, flush = false, className = '', children }) {
  return (
    <section aria-label={title} className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-card)] ${className}`}>
      <div className="fx-head flex min-h-10 flex-wrap items-center justify-between gap-2 px-3.5 pb-1 pt-1.5">
        <h2 className="flex items-center gap-2 text-sm font-semibold tracking-tight text-[var(--foreground)]">
          {Icon && <Icon className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />}
          {title}
        </h2>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {flush ? children : <div className="fx-body px-3.5 pb-3.5 pt-1">{children}</div>}
    </section>
  );
}
