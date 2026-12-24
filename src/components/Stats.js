const TONES = { ok: 'text-[var(--ok)]', warn: 'text-[var(--warn)]', bad: 'text-[var(--bad)]' };

/** The headline figures of a result: [{ label, value, tone }]. */
export default function Stats({ items }) {
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--border)] lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none">
      {items.map(({ label, value, tone }) => (
        <div key={label} className="space-y-1 bg-[var(--card)] px-5 py-4">
          <dt className="text-xs text-[var(--text-muted)]">{label}</dt>
          <dd className={`font-mono text-xl font-bold ${TONES[tone] || 'text-[var(--foreground)]'}`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
