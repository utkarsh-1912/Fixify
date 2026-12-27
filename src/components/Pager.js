'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

/** First, previous, a page number to type in, next, last. */
export function PageButtons({ page, pageCount, onPage }) {
  const [draft, setDraft] = useState(null); // what is being typed, until Enter or leaving the box
  const commit = () => {
    const n = Math.round(Number(draft));
    if (draft?.trim() && Number.isFinite(n)) onPage(Math.min(pageCount, Math.max(1, n)));
    setDraft(null);
  };
  const button = (Icon, label, to, off) => <button type="button" className="fx-icon-btn" onClick={() => onPage(to)} disabled={off} title={label} aria-label={label}><Icon aria-hidden="true" /></button>;
  return (
    <div role="group" aria-label="Pages" className="flex items-center gap-0.5">
      {button(ChevronsLeft, 'First Page', 1, page === 1)}
      {button(ChevronLeft, 'Previous Page', page - 1, page === 1)}
      <label className="flex items-center gap-1.5 px-1 tabular-nums">
        <input
          inputMode="numeric" aria-label="Page" title="Type a page number and press Enter" className="fx-input !min-h-0 w-12 !px-1 !py-1 text-center"
          value={draft ?? page} onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } if (e.key === 'Escape') setDraft(null); }}
        />
        of {pageCount.toLocaleString('en-US')}
      </label>
      {button(ChevronRight, 'Next Page', page + 1, page === pageCount)}
      {button(ChevronsRight, 'Last Page', pageCount, page === pageCount)}
    </div>
  );
}

/** What part of a list is shown, how many per page, and the page buttons. `pageSize` is a number or "all". Pages count from 1. */
export default function Pager({ page, pageCount, total, noun = 'rows', pageSize, sizes = [10, 20, 50, 100], allowAll = true, onPage, onPageSize }) {
  const size = pageSize === 'all' ? total : pageSize;
  const from = Math.min(total, (page - 1) * size + 1);
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 sm:gap-x-4 text-xs text-[var(--text-muted)]">
      <span className={`tabular-nums ${pageCount > 1 ? 'hidden sm:inline' : ''}`}>{from.toLocaleString('en-US')} to {Math.min(total, page * size).toLocaleString('en-US')} of {total.toLocaleString('en-US')} {noun}</span>
      {pageCount > 1 && <PageButtons page={page} pageCount={pageCount} onPage={onPage} />}
      {onPageSize && (
        <label className="flex items-center gap-2">
          <span className="hidden sm:inline">Per page</span>
          <select aria-label="Rows per page" value={pageSize} onChange={(e) => onPageSize(e.target.value === 'all' ? 'all' : Number(e.target.value))} className="fx-input">
            {sizes.map((n) => <option key={n} value={n}>{n}</option>)}
            {allowAll && <option value="all">All</option>}
          </select>
        </label>
      )}
    </div>
  );
}
