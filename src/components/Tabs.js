/** A switch between a few views: options is [{ id, label, icon }]. */
export default function Tabs({ label, options, value, onChange, disabled }) {
  return (
    <div role="group" aria-label={label} className="fx-tab-group w-fit">
      {options.map(({ id, label: text, icon: Icon }) => (
        <button key={id} type="button" aria-pressed={value === id} disabled={disabled} onClick={() => onChange(id)} className={`fx-tab${value === id ? ' active' : ''}`}>
          {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />} {text}
        </button>
      ))}
    </div>
  );
}
