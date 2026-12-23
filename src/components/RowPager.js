'use client';

import { useState } from 'react';

/**
 * Renders `items` one page at a time, so a list of any length stays responsive.
 * children(item, index) gets the index in the whole list. Set colSpan inside a <tbody>.
 * When `focusIndex` changes, the page holding that item is shown.
 */
export default function RowPager({ items, pageSize = 500, focusIndex = -1, colSpan, children }) {
  const [page, setPage] = useState(0);
  const [lastFocus, setLastFocus] = useState(-1);
  if (focusIndex !== lastFocus) {
    setLastFocus(focusIndex);
    if (focusIndex >= 0) setPage(Math.floor(focusIndex / pageSize));
  }

  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(page, pages - 1); // the list may have shrunk after filtering
  const start = current * pageSize;
  const rows = items.slice(start, start + pageSize).map((item, i) => children(item, start + i));
  if (pages === 1) return rows;

  const controls = (
    <div className="flex flex-wrap items-center justify-center gap-3 py-2 text-[10px] font-mono text-[var(--text-muted)]">
      <button type="button" className="fx-btn-secondary px-2 py-1" disabled={current === 0} onClick={() => setPage(current - 1)}>
        Previous
      </button>
      <span>
        {(start + 1).toLocaleString('en-US')} to {Math.min(start + pageSize, items.length).toLocaleString('en-US')} of {items.length.toLocaleString('en-US')}
      </span>
      <button type="button" className="fx-btn-secondary px-2 py-1" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>
        Next
      </button>
    </div>
  );
  return (
    <>
      {rows}
      {colSpan ? <tr><td colSpan={colSpan}>{controls}</td></tr> : controls}
    </>
  );
}
