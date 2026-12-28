const STATUS = {
  match: { label: 'Match', badge: 'badge-success', row: '' },
  mismatch: { label: 'Diff', badge: 'badge-warn', row: 'bg-warn/8' },
  missingIn1: { label: 'Missing 1', badge: 'badge-danger', row: 'bg-bad/8' },
  missingIn2: { label: 'Missing 2', badge: 'badge-danger', row: 'bg-warn/8' },
};

function Value({ value, all, meaning, wrap }) {
  const cls = wrap ? 'max-w-sm break-words' : 'block max-w-[220px] truncate max-sm:max-w-none max-sm:whitespace-normal';
  return (
    <span className={cls} title={all.join(', ')}>
      {meaning !== value ? <span className="underline decoration-dotted" title={meaning}>{value}</span> : value}
    </span>
  );
}

/** One row per tag. `wrap` shows long values in full. On a phone each tag is a block: its name and status, and both values in full below. The roles keep it a table for screen readers. */
export default function DiffTable({ rows, pair, onSelectTag, wrap = false }) {
  const open = (row, version) => onSelectTag({ pair, tag: row.tag, version, val1: row.val1, val2: row.val2, mappedVal1: row.mappedVal1, mappedVal2: row.mappedVal2 });
  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
      <table role="table" className="fx-table fx-diff-table sm:min-w-[700px]">
        <thead role="rowgroup">
          <tr role="row">{['Tag', 'Field Name', 'Message 1', 'Message 2', 'Count', 'Status'].map((h) => <th key={h} role="columnheader">{h}</th>)}</tr>
        </thead>
        <tbody role="rowgroup" className="text-[var(--foreground)]">
          {rows.map((row) => {
            const status = STATUS[row.status];
            const cell = (value, all, meaning, version) => (
              <td role="cell" className="hover:text-[var(--primary)]" onClick={(e) => { if (value !== '—') { e.stopPropagation(); open(row, version); } }}>
                <Value value={value} all={all} meaning={meaning} wrap={wrap} />
              </td>
            );
            return (
              <tr key={row.tag} role="row" data-status={row.status} onClick={() => open(row, row.status === 'missingIn1' ? pair.version2 : pair.version1)} className={`cursor-pointer border-b border-[var(--border-subtle)] hover:bg-[var(--card-hover)] ${status.row}`}>
                <td role="cell" className="font-bold">
                  <button type="button" className="cursor-pointer" aria-label={`Details of tag ${row.tag}`}>{row.tag}</button>
                </td>
                <td role="cell" className="text-[var(--text-muted)]">{row.tagName}</td>
                {cell(row.val1, row.values1, row.mappedVal1, pair.version1)}
                {cell(row.val2, row.values2, row.mappedVal2, pair.version2)}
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
