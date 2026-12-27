/** A titled card. `flush` lets a table reach the edges. */
export default function Panel({ icon: Icon, title, actions, flush = false, className = '', children }) {
  return (
    <section aria-label={title} className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-card)] ${className}`}>
      <div className="fx-head flex min-h-14 flex-wrap items-center justify-between gap-3 px-5 pb-2 pt-3">
        <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight text-[var(--foreground)]">
          {Icon && <Icon className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />}
          {title}
        </h2>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {flush ? children : <div className="fx-body px-5 pb-5 pt-2">{children}</div>}
    </section>
  );
}
