'use client';

import { useState } from 'react';
import { PageButtons } from './Pager';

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
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 py-1.5 text-xs text-[var(--text-muted)]">
      <span className="tabular-nums">{(start + 1).toLocaleString('en-US')} to {Math.min(start + pageSize, items.length).toLocaleString('en-US')} of {items.length.toLocaleString('en-US')}</span>
      <PageButtons page={current + 1} pageCount={pages} onPage={(n) => setPage(n - 1)} />
    </div>
  );
  return (
    <>
      {rows}
      {colSpan ? <tr><td colSpan={colSpan}>{controls}</td></tr> : controls}
    </>
  );
}
