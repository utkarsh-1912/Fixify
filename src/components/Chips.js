/** Filters with the number each one leaves: options is [{ id, label, count }]. With `oneRow` phones scroll them sideways. */
export default function Chips({ label, options, value, onChange, oneRow = false }) {
  return (
    <div role="group" aria-label={label} className={`flex gap-1.5 ${oneRow ? 'scrollbar-hidden min-w-0 max-w-full overflow-x-auto sm:flex-wrap sm:overflow-visible' : 'flex-wrap'}`}>
      {options.map(({ id, label: text, count }) => (
        <button key={id} type="button" aria-pressed={value === id} aria-label={count === undefined ? undefined : `${text}, ${count.toLocaleString('en-US')}`} onClick={() => onChange(id)} className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${value === id ? 'border-[var(--primary)] bg-[var(--primary-faint)]' : 'border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--card-hover)]'}`}>
          {text} {count !== undefined && <span className="rounded-md bg-[var(--shade-5)] px-1.5 leading-5 tabular-nums">{count.toLocaleString('en-US')}</span>}
        </button>
      ))}
    </div>
  );
}
