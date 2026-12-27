'use client';

import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';

/** The watched symbols, and a search that adds more. */
export default function Watchlist({ symbols, selected, sentiment, onSelect, onAdd, onRemove }) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState(null); // null while searching
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    if (!query.trim()) return undefined;
    let old = false;
    setFound(null);
    const timer = setTimeout(async () => {
      try {
        const json = await (await fetch(`/api/market-data?q=${encodeURIComponent(query)}`)).json();
        if (!old) setFound(json.data || []);
      } catch { if (!old) setFound([]); }
    }, 300);
    return () => { old = true; clearTimeout(timer); };
  }, [query]);
  useEffect(() => {
    const away = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, []);
  const add = (symbol) => { onAdd(symbol.toUpperCase()); setQuery(''); setOpen(false); };

  return (
    <div className="space-y-2">
      <div ref={box} className="relative">
        <label className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
          <input type="search" aria-label="Add a symbol" placeholder="Add a symbol or company" value={query} onFocus={() => setOpen(true)} onChange={(e) => { setQuery(e.target.value); setOpen(true); }} onKeyDown={(e) => { if (e.key === 'Enter' && found?.length) add(found[0].symbol); else if (e.key === 'Escape') setOpen(false); }} className="fx-input w-full !pl-9" /></label>
        {open && query.trim() && (
          <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--card)] p-1 shadow-[var(--shadow-raised)]">
            {!found ? <p role="status" className="p-2 text-sm text-[var(--text-muted)]">Searching…</p> : found.length === 0 ? <p role="status" className="p-2 text-sm text-[var(--text-muted)]">Nothing found.</p> : found.map((item) => (
              <button key={item.symbol} type="button" onClick={() => add(item.symbol)} className="block w-full cursor-pointer rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--card-hover)]"><span className="text-sm font-semibold">{item.symbol}</span> <span className="block truncate text-xs text-[var(--text-muted)]">{[item.name, item.exchange].filter(Boolean).join(', ')}</span></button>
            ))}
          </div>
        )}
      </div>
      <ul className="max-h-60 overflow-y-auto">
        {symbols.map((s) => (
          <li key={s} className={`flex items-center gap-1 rounded-lg pl-2.5 ${s === selected ? 'bg-[var(--primary-faint)]' : 'hover:bg-[var(--card-hover)]'}`}>
            <button type="button" aria-pressed={s === selected} onClick={() => onSelect(s)} className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 py-1.5 text-left text-sm font-medium"><span className="truncate">{s}</span><span className="text-xs font-normal text-[var(--text-muted)]">{sentiment(s)}</span></button>
            <button type="button" title={`Remove ${s}`} aria-label={`Remove ${s}`} onClick={() => onRemove(s)} className="fx-icon-btn"><X aria-hidden="true" /></button>
          </li>
        ))}
        {symbols.length === 0 && <li className="py-2 text-sm text-[var(--text-muted)]">No symbols yet.</li>}
      </ul>
    </div>
  );
}
