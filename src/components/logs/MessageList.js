'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Copy } from 'lucide-react';
import Pager from '@/components/Pager';
import { copyText } from '@/lib/copyText';
import { messageColumns, referenceTitle } from '@/lib/messagesCsv';

const SIZES = [50, 100, 250, 500, 1000];
const STATUS = { 1: 'fx-status-part', 2: 'fx-status-done', 8: 'fx-status-bad' }; // OrdStatus (39): partly filled, filled, rejected
const CHUNK = 50; // rows added at a time while scrolling within a page

/**
 * The messages of one log, a page at a time. Only the rows near the screen are drawn; more follow while scrolling.
 * The rows scroll between the column names and the page controls, and each list has its own page and page size.
 * `focus` is the selected line: when it is chosen elsewhere, its page is shown. `mark` names a line's file in a merged list.
 */
export default function MessageList({ lines, query, matches, delimiter, view, pageSize: usual, onPageSize, focus, highlighted, mark, onSelect }) {
  const q = useDeferredValue(query);
  const shown = useMemo(() => (q.trim() ? lines.filter((l) => matches(l.content, q, delimiter)) : lines), [lines, q, delimiter, matches]);
  const [pageSize, setPageSize] = useState(usual); // of this list alone; the last choice is what new lists start with
  const [page, setPage] = useState(1);
  const [drawn, setDrawn] = useState(CHUNK);
  const [last, setLast] = useState({});
  const top = useRef(null);
  const more = useRef(null);

  const pageCount = Math.max(1, Math.ceil(shown.length / pageSize));
  const go = (n) => { setPage(n); setDrawn(CHUNK); };
  // A new filter starts at the first page; a message chosen elsewhere brings its own page and enough rows to show it.
  if (last.shown !== shown || last.focus !== focus || last.pageSize !== pageSize) {
    setLast({ shown, focus, pageSize });
    const at = focus ? shown.findIndex((l) => l.id === focus) : -1;
    if (at >= 0 && (last.focus !== focus || last.pageSize !== pageSize)) {
      const next = Math.floor(at / pageSize) + 1;
      setPage(next);
      setDrawn((n) => Math.max(next === page ? n : CHUNK, (at % pageSize) + CHUNK));
    } else if (last.shown !== shown || last.pageSize !== pageSize) go(1);
  }

  const current = Math.min(page, pageCount);
  const start = (current - 1) * pageSize;
  const onPage = Math.min(pageSize, shown.length - start);
  const rows = shown.slice(start, start + Math.min(drawn, onPage));
  const hasMore = rows.length < onPage;
  const idTitle = useMemo(() => (view === 'table' ? referenceTitle(shown.slice(start, start + pageSize), delimiter) : ''), [view, shown, start, pageSize, delimiter]);
  useEffect(() => {
    if (!hasMore) return undefined;
    const observer = new IntersectionObserver(([e]) => e.isIntersecting && setDrawn((n) => n + CHUNK), { rootMargin: '600px', scrollMargin: '600px' });
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [hasMore, drawn]);

  if (!shown.length) return <p className="px-3 py-10 text-center text-sm text-[var(--text-muted)]">No messages match this filter.</p>;

  const row = (line) => ({
    id: `main-msg-${line.id}`,
    tabIndex: 0,
    'aria-selected': focus === line.id,
    className: `cursor-pointer scroll-my-16 ${highlighted === line.id ? 'fx-row-flash' : ''}`,
    onClick: () => onSelect(line),
    onKeyDown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onSelect(line); },
  });
  const number = (line, i) => (
    <td className="w-px whitespace-nowrap text-right text-[var(--text-muted)]">
      <span className="inline-flex items-center gap-1.5">
        {line.validation && !line.validation.isValid && <span role="img" aria-label="Has errors" title="The checksum or length is wrong" className="h-1.5 w-1.5 rounded-full bg-bad" />}
        {mark && <b className="fx-file-mark" title={line.files?.[0]}>{mark(line)}</b>}
        {(start + i + 1).toLocaleString('en-US')}
      </span>
    </td>
  );
  const actions = (line) => (
    <td className="fx-col-act w-px !py-0 !pl-0 text-right">
      <span className="fx-row-actions">
        <button type="button" title="Copy this message" aria-label="Copy this message" onClick={(e) => { e.stopPropagation(); copyText(line.content); }} className="fx-icon-btn !h-6 !w-6"><Copy aria-hidden="true" /></button>
        <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
      </span>
    </td>
  );

  return (
    <div className="fx-message-list">
      <div ref={top} className="fx-messages ws-scroll">
      <table className={`fx-table ${view === 'table' ? `fx-message-table ${mark ? 'fx-with-mark' : ''}` : ''}`}>
        {view === 'table' && (
          <thead className="sticky top-0 z-[1]">
            <tr><th className="fx-col-no text-right">No.</th><th className="fx-col-time">Time</th><th className="fx-col-name">Message</th><th className="fx-col-from">From, to</th><th className="fx-col-id truncate" title={idTitle}>{idTitle}</th><th className="fx-col-raw">Raw message</th><th className="fx-col-act"><span className="sr-only">Actions</span></th></tr>
          </thead>
        )}
        <tbody>
          {rows.map((line, i) => {
            if (view !== 'table') return <tr key={line.id} {...row(line)}>{number(line, i)}<td className="break-all font-mono text-xs leading-relaxed text-[var(--foreground)]">{line.content}</td>{actions(line)}</tr>;
            const { time, name, status, statusName, from, to, reference } = messageColumns(line, delimiter);
            return (
              <tr key={line.id} {...row(line)}>
                {number(line, i)}
                <td className="truncate" title={time}>{time.slice(time.indexOf('-') + 1).slice(0, 15)}</td>
                <td className="text-[var(--foreground)]"><span className="fx-message-name">
                  <span className="truncate" title={name}>{name}</span>
                  {status && <span className={`fx-status ${STATUS[status] || ''}`}>{statusName}</span>}
                </span></td>
                <td className="fx-col-from truncate" title={[from, to].filter(Boolean).join(' → ')}>{[from, to].filter(Boolean).join(' → ')}</td>
                <td className="fx-col-id truncate" title={reference.id && `${reference.field}: ${reference.id}`}>{reference.id}</td>
                <td className="fx-col-raw truncate font-mono text-xs">{line.content}</td>
                {actions(line)}
              </tr>
            );
          })}
        </tbody>
      </table>
      {hasMore && <p ref={more} className="py-3 text-center text-xs text-[var(--text-muted)]">Loading more…</p>}
      </div>
      <div className="sticky -bottom-px z-[2] mt-auto shrink-0 border-t border-[var(--border)] bg-[var(--card)] px-3 pb-2 pt-1.5">
        <Pager page={current} pageCount={pageCount} total={shown.length} noun="messages" pageSize={pageSize} sizes={SIZES} allowAll={false} onPageSize={(n) => { setPageSize(n); onPageSize(n); }}
          onPage={(n) => {
            go(n);
            // The rows scroll in their own frame, or with the page on small screens.
            if (getComputedStyle(top.current).overflowY === 'visible') top.current.scrollIntoView({ block: 'start' });
            else top.current.scrollTop = 0;
          }} />
      </div>
    </div>
  );
}
