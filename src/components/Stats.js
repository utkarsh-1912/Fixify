const TONES = { ok: 'text-ok', warn: 'text-warn', bad: 'text-bad' };

/** The headline figures of a result: [{ label, value, tone, hint, onClick, active, title }]. */
export default function Stats({ items }) {
  return (
    <dl className="grid grid-cols-2 gap-3 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
      {items.map(({ label, value, tone, hint, onClick, active, title }) => (
        <div key={label} className={`relative min-w-0 space-y-1.5 rounded-2xl border bg-[var(--card)] px-4 py-3 sm:px-5 sm:py-4 shadow-[var(--shadow-card)] last:odd:col-span-2 lg:last:odd:col-span-1 ${onClick ? 'hover:bg-[var(--card-hover)]' : ''} ${active ? 'border-[var(--primary)]' : 'border-[var(--border)]'}`}>
          <dt className="text-sm text-[var(--text-muted)]">{label}</dt>
          <dd className={`truncate text-2xl sm:text-3xl font-medium tracking-tight tabular-nums ${TONES[tone] || 'text-[var(--foreground)]'}`}>{value}</dd>
          {hint && <dd className="hidden truncate text-xs sm:block text-[var(--text-muted)]" title={hint}>{hint}</dd>}
          {onClick && <button type="button" onClick={onClick} aria-pressed={active} aria-label={`${label}: ${value}`} title={title} className="absolute inset-0 cursor-pointer" />}
        </div>
      ))}
    </dl>
  );
}
