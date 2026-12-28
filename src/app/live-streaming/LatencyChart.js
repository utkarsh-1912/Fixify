/** The latency of the last messages. The scale follows the slowest one; messages with an alert are red. */
export default function LatencyChart({ points, limit, width = 800, height = 160 }) {
  const left = 44;
  const bottom = 8;
  const top = 10;
  const peak = Math.max(10, limit || 0, ...points.map((p) => p.latency));
  const unit = 10 ** Math.floor(Math.log10(peak));
  const max = [1, 2, 5, 10].map((n) => n * unit).find((n) => n >= peak);
  const x = (i) => left + (i / Math.max(1, points.length - 1)) * (width - left - 12);
  const y = (ms) => height - bottom - (ms / max) * (height - bottom - top);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Latency of the last ${points.length} messages, up to ${Math.max(0, ...points.map((p) => p.latency))} ms`} className="block h-auto w-full">
      {[0, 0.5, 1].map((part) => <g key={part}><line x1={left} x2={width - 12} y1={y(max * part)} y2={y(max * part)} stroke="var(--border)" /><text x={left - 8} y={y(max * part) + 4} textAnchor="end" fontSize="11" fill="var(--text-muted)">{max * part} ms</text></g>)}
      {limit > 0 && limit <= max && <line x1={left} x2={width - 12} y1={y(limit)} y2={y(limit)} stroke="var(--bad)" strokeDasharray="4 4"><title>{`Alert above ${limit} ms`}</title></line>}
      <polyline fill="none" stroke="var(--primary)" strokeWidth="1.5" strokeLinejoin="round" points={points.map((p, i) => `${x(i)},${y(p.latency)}`).join(' ')} />
      {points.map((p, i) => {
        const alert = p.isGap || p.reasons.length > 0;
        return <circle key={p.id} cx={x(i)} cy={y(p.latency)} r={alert ? 4.5 : 3} fill={alert ? 'var(--bad)' : 'var(--card)'} stroke={alert ? 'var(--bad)' : 'var(--primary)'} strokeWidth="1.5"><title>{[`${p.msgName}, ${p.latency} ms`, ...p.reasons].join(', ')}</title></circle>;
      })}
    </svg>
  );
}
