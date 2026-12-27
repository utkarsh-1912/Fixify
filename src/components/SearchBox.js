import { Search } from 'lucide-react';

export default function SearchBox({ label, placeholder, value, onChange, className = 'w-64' }) {
  return (
    <label className={`relative block max-w-full ${className}`}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
      <input type="search" aria-label={label} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} className="fx-input w-full !pl-9" />
    </label>
  );
}
