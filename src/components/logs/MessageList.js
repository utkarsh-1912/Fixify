'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import Pager from '@/components/Pager';
import { getTagValue, getValueMeaning } from '@/lib/fixParser';

const SIZES = [50, 100, 250, 500, 1000];
const CHUNK = 50; // rows added at a time while scrolling within a page

/**
 * The messages of one log, a page at a time. Only the rows near the screen are drawn; more follow while scrolling.
 * `focus` is the selected line: when it is chosen elsewhere, its page is shown. `mark` names a line's file in a merged list.
 */
export default function MessageList({ lines, query, matches, delimiter, view, pageSize, onPageSize, focus, highlighted, mark, onSelect }) {
  const q = useDeferredValue(query);
  const shown = useMemo(() => (q.trim() ? lines.filter((l) => matches(l.content, q, delimiter)) : lines), [lines, q, delimiter, matches]);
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
  useEffect(() => {
    if (!hasMore) return undefined;
    const observer = new IntersectionObserver(([e]) => e.isIntersecting && setDrawn((n) => n + CHUNK), { rootMargin: '600px' });
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [hasMore, drawn]);

  if (!shown.length) return <p className="px-3 py-10 text-center text-sm text-[var(--text-muted)]">No messages match this filter.</p>;

  const tag = (line, n) => getTagValue(line.content, n, delimiter) || '';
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

  return (
    <div ref={top} className="fx-messages">
      <table className="fx-table">
        {view === 'table' && (
          <thead className="sticky top-0 z-[1]">
            <tr><th className="text-right">No.</th><th>Time</th><th>Message</th><th className="fx-wide">From, to</th><th>Order</th><th className="fx-wide">Raw message</th></tr>
          </thead>
        )}
        <tbody>
          {rows.map((line, i) => {
            if (view !== 'table') return <tr key={line.id} {...row(line)}>{number(line, i)}<td className="break-all font-mono text-xs leading-relaxed text-[var(--foreground)]">{line.content}</td></tr>;
            const type = tag(line, '35');
            const status = type === '8' ? tag(line, '39') : '';
            const time = tag(line, '90052') || tag(line, '52');
            const order = tag(line, '11') || tag(line, '37');
            return (
              <tr key={line.id} {...row(line)}>
                {number(line, i)}
                <td className="whitespace-nowrap" title={time}>{time.slice(time.indexOf('-') + 1).slice(0, 15)}</td>
                <td className="whitespace-nowrap text-[var(--foreground)]">
                  {type ? getValueMeaning('35', type) : 'Not a FIX message'}
                  {status && <span className={`ml-1.5 text-xs ${status === '8' ? 'text-bad' : 'text-[var(--text-muted)]'}`}>{getValueMeaning('39', status)}</span>}
                </td>
                <td className="fx-wide whitespace-nowrap">{[tag(line, '49'), tag(line, '56')].filter(Boolean).join(' → ')}</td>
                <td className="max-w-36 truncate" title={order}>{order}</td>
                <td className="fx-wide w-full max-w-0 truncate font-mono text-xs">{line.content}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {hasMore && <p ref={more} className="py-3 text-center text-xs text-[var(--text-muted)]">Loading more…</p>}
      <div className="sticky -bottom-px z-[2] border-t border-[var(--border)] bg-[var(--card)] px-3 pb-2 pt-1.5">
        <Pager page={current} pageCount={pageCount} total={shown.length} noun="messages" pageSize={pageSize} sizes={SIZES} allowAll={false} onPageSize={onPageSize}
          onPage={(n) => { go(n); top.current.scrollIntoView({ block: 'start' }); }} />
      </div>
    </div>
  );
}
