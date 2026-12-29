import { useState } from 'react';

const STATUS = {
  match: { label: 'Match', badge: 'badge-success', row: '' },
  mismatch: { label: 'Diff', badge: 'badge-warn', row: 'bg-warn/8' },
  moved: { label: 'Other order', badge: 'badge-warn', row: 'bg-warn/8' },
  missingIn1: { label: 'Missing 1', badge: 'badge-danger', row: 'bg-bad/8' },
  missingIn2: { label: 'Missing 2', badge: 'badge-danger', row: 'bg-warn/8' },
};

const shown = (v) => v || '(empty)';

/** The value of a field, or a few of a repeating one with a button for the rest. The few are those that differ, if any do. */
function Value({ all, meanings, differs, wrap }) {
  const [open, setOpen] = useState(false);
  const first = wrap ? 8 : 3;
  const more = all.length - first;
  const order = all.map((_, i) => i);
  const few = more > 0 && !open ? [...order.filter((i) => differs[i]), ...order.filter((i) => !differs[i])].slice(0, first).sort((x, y) => x - y) : order;
  const text = all.length === 0 ? '—' : few.map((i) => shown(all[i])).join(', ');
  const content = open && differs.includes(true) ? few.map((i, n) => <span key={i}>{n > 0 && ', '}{differs[i] ? <mark className="rounded bg-[var(--shade-5)] px-0.5 font-semibold text-[var(--foreground)]">{shown(all[i])}</mark> : shown(all[i])}</span>) : text;
  const meaning = meanings.some((m, i) => m !== all[i]) ? meanings.slice(0, 40).join(', ') : undefined;
  const cls = wrap || open ? 'max-w-sm break-words' : 'min-w-0 max-w-[220px] truncate max-sm:max-w-none max-sm:whitespace-normal';
  return (
    <span className={open ? 'block space-y-1' : 'flex flex-wrap items-baseline gap-x-1.5'}>
      <span className={`${cls} ${open ? 'block max-h-60 overflow-y-auto' : ''} ${meaning ? 'underline decoration-dotted' : ''}`} title={meaning ?? (open ? undefined : text)}>{content}</span>
      {more > 0 && (
        <button type="button" aria-expanded={open} onClick={(e) => { e.stopPropagation(); setOpen(!open); }} className="shrink-0 cursor-pointer rounded-md bg-[var(--shade-5)] px-1.5 font-sans text-xs font-medium text-[var(--text-muted)] hover:text-[var(--foreground)]">{open ? 'Less' : `+${more} more`}</button>
      )}
    </span>
  );
}

/** One row per tag. `wrap` shows long values in full. On a phone each tag is a block: its name and status, and both values in full below. The roles keep it a table for screen readers. */
export default function DiffTable({ rows, pair, onSelectTag, wrap = false }) {
  const open = (row, version) => onSelectTag({ pair, tag: row.tag, version, val1: row.val1, val2: row.val2, mappedVal1: row.mappedVal1, mappedVal2: row.mappedVal2, values: row.values });
  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
      <table role="table" className="fx-table fx-diff-table sm:min-w-[700px]">
        <thead role="rowgroup">
          <tr role="row">{['Tag', 'Field Name', 'Message 1', 'Message 2', 'Count', 'Status'].map((h) => <th key={h} role="columnheader">{h}</th>)}</tr>
        </thead>
        <tbody role="rowgroup" className="text-[var(--foreground)]">
          {rows.map((row) => {
            const status = STATUS[row.status];
            const cell = (all, meanings, differs, version) => (
              <td role="cell" className="hover:text-[var(--primary)]" onClick={(e) => { if (all.length) { e.stopPropagation(); open(row, version); } }}>
                <Value all={all} meanings={meanings} differs={differs} wrap={wrap} />
              </td>
            );
            return (
              <tr key={row.tag} role="row" data-status={row.status} onClick={() => open(row, row.status === 'missingIn1' ? pair.version2 : pair.version1)} className={`cursor-pointer border-b border-[var(--border-subtle)] hover:bg-[var(--card-hover)] ${status.row}`}>
                <td role="cell" className="font-bold">
                  <button type="button" className="cursor-pointer" aria-label={`Details of tag ${row.tag}`}>{row.tag}</button>
                </td>
                <td role="cell" className="text-[var(--text-muted)]">{row.tagName}</td>
                {cell(row.values1, row.mappedValues1, row.differs1, pair.version1)}
                {cell(row.values2, row.mappedValues2, row.differs2, pair.version2)}
                <td role="cell" className="text-[var(--text-muted)]">{row.occurrences}</td>
                <td role="cell"><span className={status.badge}>{status.label}</span></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
