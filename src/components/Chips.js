/** Filters with the number each one leaves: options is [{ id, label, count }]. */
export default function Chips({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map(({ id, label: text, count }) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium ${value === id ? 'border-[var(--primary)] bg-[var(--primary-faint)]' : 'border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--card-hover)]'}`}>
          {text} {count !== undefined && <span className="tabular-nums">{count.toLocaleString('en-US')}</span>}
        </button>
      ))}
    </div>
  );
}
