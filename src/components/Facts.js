/** Names and values under each other: rows is [[label, value]]; empty values are left out. */
export default function Facts({ rows }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
      {rows.filter(([, value]) => value !== undefined && value !== null && value !== '').map(([label, value]) => (
        <div key={label} className="contents"><dt className="text-[var(--text-muted)]">{label}</dt><dd className="min-w-0 break-words text-right tabular-nums">{value}</dd></div>
      ))}
    </dl>
  );
}
