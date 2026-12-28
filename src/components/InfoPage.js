/** The layout of the pages that are read, not worked in: About, Privacy and Contact. */
export default function InfoPage({ title, lead, actions, children }) {
  return (
    <div className="mx-auto max-w-5xl space-y-10 pb-8 pt-4 sm:pt-8">
      <header className="space-y-3">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
        <p className="max-w-2xl text-base text-[var(--text-muted)]">{lead}</p>
        {actions && <div className="flex flex-wrap gap-2 pt-1">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export function InfoSection({ title, lead, actions, children }) {
  return (
    <section aria-label={title} className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div><h2 className="text-xl font-semibold tracking-tight">{title}</h2>{lead && <p className="text-sm text-[var(--text-muted)]">{lead}</p>}</div>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** An icon, a title and a few lines. `note` is a short label under the title; `children` go below the text. */
export function InfoCard({ icon: Icon, title, note, text, children, as: Tag = 'div', className = '', ...rest }) {
  return (
    <Tag className={`flex gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-card)] ${className}`} {...rest}>
      {Icon && <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--primary-faint)] text-[var(--primary)]"><Icon className="h-4 w-4" aria-hidden="true" /></span>}
      <div className="min-w-0 space-y-1">
        <h3 className="font-semibold leading-snug">{title}</h3>
        {note && <p className="text-xs font-medium">{note}</p>}
        <p className="text-sm text-[var(--text-muted)]">{text}</p>
        {children}
      </div>
    </Tag>
  );
}
