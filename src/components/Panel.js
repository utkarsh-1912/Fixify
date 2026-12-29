'use client';

import FoldButton from './FoldButton';
import useClosed from './useClosed';

/** A titled card. `flush` lets a table reach the edges; `collapsible` lets its title fold it away. */
export default function Panel({ icon: Icon, title, actions, flush = false, collapsible = false, reveal, badge, className = '', children }) {
  const [closed, toggle] = useClosed(title, collapsible, reveal);
  const name = <>{Icon && <Icon className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />}{title}</>;
  return (
    <section aria-label={title} className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-card)] ${className}`}>
      <div className="fx-head flex min-h-10 flex-wrap items-center justify-between gap-2 px-2.5 pb-1 pt-1.5">
        <h2 className="flex items-center gap-2 text-sm font-semibold tracking-tight text-[var(--foreground)]">
          {collapsible ? <FoldButton closed={closed} onClick={toggle}>{name}</FoldButton> : name}
        </h2>
        {badge && <div className="flex flex-wrap items-center gap-1.5">{badge}</div>}
        {actions && !closed && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {flush ? !closed && children : <div hidden={closed} className="fx-body fx-unfold px-2.5 pb-2.5 pt-1">{children}</div>}
    </section>
  );
}
