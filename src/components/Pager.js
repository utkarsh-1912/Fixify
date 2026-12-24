import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

const button =
  'inline-flex cursor-pointer items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--card)] p-2 hover:text-[var(--foreground)] disabled:pointer-events-none disabled:opacity-30';

/** Page controls for a table. `pageSize` is a number or "all". Pages count from 1. */
export default function Pager({ page, pageCount, total, noun = 'rows', pageSize, sizes = [10, 20, 50, 100], allowAll = true, onPage, onPageSize }) {
  const near = Array.from({ length: pageCount }, (_, i) => i + 1).filter((n) => Math.abs(n - page) <= 2 || n === 1 || n === pageCount);
  return (
    <div className="flex flex-col items-center justify-between gap-4 pt-3 font-mono text-xs text-[var(--text-muted)] sm:flex-row">
      <div className="flex items-center gap-3">
        <span>Page {page} of {pageCount} ({total.toLocaleString('en-US')} {noun})</span>
        {onPageSize && (
          <select aria-label="Rows per page" value={pageSize} onChange={(e) => onPageSize(e.target.value === 'all' ? 'all' : Number(e.target.value))} className="fx-input cursor-pointer px-2 py-1.5">
            {sizes.map((size) => <option key={size} value={size}>{size}</option>)}
            {allowAll && <option value="all">All ({total})</option>}
          </select>
        )}
      </div>
      {pageCount > 1 && (
        <div className="flex items-center gap-2">
          <button type="button" className={button} onClick={() => onPage(1)} disabled={page === 1} title="First Page"><ChevronsLeft className="h-4 w-4" /></button>
          <button type="button" className={button} onClick={() => onPage(page - 1)} disabled={page === 1} title="Previous Page"><ChevronLeft className="h-4 w-4" /></button>
          <span className="hidden items-center gap-1 sm:flex">
            {near.map((n, i) => (
              <span key={n} className="flex items-center gap-1">
                {i > 0 && n - near[i - 1] > 1 && <span className="px-1">...</span>}
                <button type="button" onClick={() => onPage(n)} aria-current={n === page ? 'page' : undefined} className={`cursor-pointer rounded-md px-2.5 py-1 ${n === page ? 'bg-[var(--primary)] font-extrabold text-[var(--background)]' : 'hover:bg-[var(--card-hover)]'}`}>
                  {n}
                </button>
              </span>
            ))}
          </span>
          <button type="button" className={button} onClick={() => onPage(page + 1)} disabled={page === pageCount} title="Next Page"><ChevronRight className="h-4 w-4" /></button>
          <button type="button" className={button} onClick={() => onPage(pageCount)} disabled={page === pageCount} title="Last Page"><ChevronsRight className="h-4 w-4" /></button>
        </div>
      )}
    </div>
  );
}
