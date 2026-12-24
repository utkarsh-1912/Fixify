/** A titled card. `flush` lets a table reach the edges. */
export default function Panel({ icon: Icon, title, actions, flush = false, className = '', children }) {
  return (
    <section aria-label={title} className={`flex min-w-0 flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] ${className}`}>
      <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-2.5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
          {Icon && <Icon className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />}
          {title}
        </h2>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {flush ? children : <div className="p-5">{children}</div>}
    </section>
  );
}
