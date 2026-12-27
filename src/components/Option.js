'use client';

import { cloneElement, useId } from 'react';

/** A setting that is on or off: its name, a line about it, and a switch. */
export default function Option({ label, hint, checked, onChange, disabled }) {
  return (
    <label className={`flex items-start justify-between gap-4 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <span className="min-w-0"><span className="block text-sm font-medium">{label}</span>{hint && <span className="block text-xs text-[var(--text-muted)]">{hint}</span>}</span>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** A label above one control. */
export function Field({ label, hint, children }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-medium text-[var(--text-muted)]">{label}</label>
      {cloneElement(children, { id, 'aria-describedby': hint ? `${id}-hint` : undefined })}
      {hint && <p id={`${id}-hint`} className="text-xs text-[var(--text-muted)]">{hint}</p>}
    </div>
  );
}
