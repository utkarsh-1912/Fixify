const STATUS = {
  match: { label: 'Match', badge: 'badge-success', row: '' },
  mismatch: { label: 'Diff', badge: 'badge-warn', row: 'bg-yellow-500/8' },
  missingIn1: { label: 'Missing 1', badge: 'badge-danger', row: 'bg-red-500/8' },
  missingIn2: { label: 'Missing 2', badge: 'badge-danger', row: 'bg-orange-500/8' },
};

function Value({ value, all, meaning, wrap }) {
  const cls = wrap ? 'max-w-sm break-words' : 'block max-w-[220px] truncate';
  return (
    <span className={cls} title={all.join(', ')}>
      {meaning !== value ? <span className="underline decoration-dotted" title={meaning}>{value}</span> : value}
    </span>
  );
}

/** One row per tag. `wrap` shows long values in full. */
export default function DiffTable({ rows, pair, onSelectTag, wrap = false }) {
  const open = (row, version) => onSelectTag({ tag: row.tag, version, val1: row.val1, val2: row.val2, mappedVal1: row.mappedVal1, mappedVal2: row.mappedVal2 });
  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
      <table className="w-full min-w-[700px] text-left font-mono text-xs">
        <thead className="border-b border-[var(--border)] bg-[var(--background)] text-[var(--text-muted)]">
          <tr>{['Tag', 'Field Name', 'Message 1', 'Message 2', 'Count', 'Status'].map((h) => <th key={h} className="px-4 py-2.5 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const status = STATUS[row.status];
            const cell = (value, all, meaning, version) => (
              <td className="px-4 py-2.5 hover:text-[var(--primary)]" onClick={(e) => { if (value !== '—') { e.stopPropagation(); open(row, version); } }}>
                <Value value={value} all={all} meaning={meaning} wrap={wrap} />
              </td>
            );
            return (
              <tr key={row.tag} onClick={() => open(row, row.status === 'missingIn1' ? pair.version2 : pair.version1)} className={`cursor-pointer border-b border-[var(--border-subtle)] hover:bg-[var(--card-hover)] ${status.row}`}>
                <td className="px-4 py-2.5 font-bold">
                  <button type="button" className="cursor-pointer" aria-label={`Details of tag ${row.tag}`}>{row.tag}</button>
                </td>
                <td className="px-4 py-2.5 text-[var(--text-muted)]">{row.tagName}</td>
                {cell(row.val1, row.values1, row.mappedVal1, pair.version1)}
                {cell(row.val2, row.values2, row.mappedVal2, pair.version2)}
                <td className="px-4 py-2.5 text-[var(--text-muted)]">{row.occurrences}</td>
                <td className="px-4 py-2.5"><span className={status.badge}>{status.label}</span></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
