/** A switch between a few views: options is [{ id, label, icon }]. With `compact` phones show only the icons. */
export default function Tabs({ label, options, value, onChange, disabled, compact = false }) {
  return (
    <div role="group" aria-label={label} className="fx-tab-group w-fit">
      {options.map(({ id, label: text, icon: Icon }) => (
        <button key={id} type="button" title={compact ? text : undefined} aria-pressed={value === id} disabled={disabled} onClick={() => onChange(id)} className={`fx-tab${value === id ? ' active' : ''}`}>
          {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />} {compact ? <span className="max-sm:sr-only">{text}</span> : text}
        </button>
      ))}
    </div>
  );
}
