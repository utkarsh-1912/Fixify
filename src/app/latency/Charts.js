'use client';

import { useMemo, useState } from 'react';
import { ZoomOut } from 'lucide-react';
import { rangeOf, sampleExtremes } from '@/lib/latencyEngine';

export const ms = (micros, digits = 3) => `${(micros / 1000).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })} ms`;
/** The value that `part` percent of the sorted values do not exceed. */
export const percentile = (sorted, part) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((sorted.length * part) / 100) - 1))] : 0);

const BUDGET = { D: 5000, F: 5000, 8: 10000 }; // microseconds; slower points are red
const budgetOf = (type) => BUDGET[type] || 15000;
const TEXT = { fontSize: 12, fill: 'var(--text-muted)' };

export function Figures({ items }) {
  return <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 border-t border-[var(--border)] pt-3 text-sm sm:grid-cols-4">{items.map(([name, value]) => <div key={name}><dt className="text-xs text-[var(--text-muted)]">{name}</dt><dd className="font-semibold tabular-nums">{value}</dd></div>)}</dl>;
}
export const Nothing = ({ children }) => <p className="flex min-h-48 items-center justify-center text-center text-sm text-[var(--text-muted)]">{children}</p>;

/** Every value in log order. Drag to zoom, point to read, click to open the message. `points`: [{ value, type, lines, open }] */
export function Timeline({ points, limit, zoom, onZoom, onOpen }) {
  const [near, setNear] = useState(null);
  const [drag, setDrag] = useState(null); // { from, to } in chart units
  const W = 800; const H = 280; const L = 82; const R = 14; const T = 14; const B = 32;
  const from = zoom?.start ?? 0;
  const shown = useMemo(() => (zoom ? points.slice(zoom.start, zoom.end + 1) : points), [points, zoom]);
  const plot = useMemo(() => {
    const values = shown.map((p) => p.value);
    const sorted = Float64Array.from(values).sort();
    const top = Math.max(1, Math.min(limit, sorted.at(-1) ?? 1));
    // One very slow message would flatten all others, so the scale is then logarithmic.
    const log = top > 10000 && top / Math.max(1, percentile(sorted, 50)) > 10;
    const scale = (v) => (log ? Math.log10(v / 1000 + 1) / Math.log10(top / 1000 + 1) : v / top);
    const back = (part) => (log ? (10 ** (part * Math.log10(top / 1000 + 1)) - 1) * 1000 : part * top);
    const dots = sampleExtremes(values, 2000).map((i) => ({ i, value: values[i], x: L + (i / Math.max(1, values.length - 1)) * (W - L - R), y: H - B - scale(Math.min(values[i], top)) * (H - B - T), slow: values[i] > limit || values[i] > budgetOf(shown[i].type), near: values[i] > budgetOf(shown[i].type) * 0.8 }));
    const { min, max } = rangeOf(values);
    return { dots, log, back, min, max, p90: percentile(sorted, 90), p99: percentile(sorted, 99) };
  }, [shown, limit]);
  if (!points.length) return <Nothing>There is nothing to measure here. Messages need SendingTime (52) and TransactTime (60), and round trips need matching ClOrdIDs (11).</Nothing>;

  const { dots } = plot;
  const xOf = (e) => { const box = e.currentTarget.getBoundingClientRect(); return Math.min(W - R, Math.max(L, ((e.clientX - box.left) / box.width) * W)); };
  const move = (e) => {
    const x = xOf(e);
    if (drag) setDrag({ ...drag, to: x });
    let low = 0; let high = dots.length - 1;
    while (low < high) { const mid = (low + high) >> 1; if (dots[mid].x < x) low = mid + 1; else high = mid; }
    setNear(low > 0 && x - dots[low - 1].x < dots[low].x - x ? dots[low - 1] : dots[low]);
  };
  const release = () => {
    if (!drag) return;
    const [a, b] = [drag.from, drag.to].sort((m, n) => m - n).map((x) => ((x - L) / (W - L - R)) * (shown.length - 1));
    setDrag(null);
    if (Math.abs(drag.to - drag.from) < 6) { if (near) onOpen(shown[near.i]); return; }
    if (Math.ceil(b) > Math.floor(a)) { setNear(null); onZoom({ start: from + Math.floor(a), end: from + Math.ceil(b) }); }
  };
  const point = near && shown[near.i];
  return (
    <div>
      <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-muted)]">
        {point ? <><strong className={`text-sm ${near.slow ? 'text-bad' : 'text-[var(--foreground)]'}`}>{ms(point.value)}</strong>{point.lines.map((line) => <span key={line}>{line}</span>)}{point.type && <span>Should take under {budgetOf(point.type) / 1000} ms</span>}</> : <span>Point at the chart to read a value, click to open the message, drag to zoom in.{plot.log && ' The scale is logarithmic.'}</span>}
        {zoom && <button type="button" onClick={() => onZoom(null)} className="fx-btn-secondary fx-btn-sm ml-auto"><ZoomOut className="h-3.5 w-3.5" aria-hidden="true" /> Show all {points.length.toLocaleString('en-US')}</button>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${shown.length} values from ${ms(plot.min)} to ${ms(plot.max)}`} className="block h-auto w-full cursor-crosshair touch-pan-y select-none" onPointerDown={(e) => { if (e.button === 0) { const x = xOf(e); setDrag({ from: x, to: x }); move(e); } }} onPointerMove={move} onPointerUp={release} onPointerLeave={() => { setDrag(null); setNear(null); }}>
        {[0, 0.25, 0.5, 0.75, 1].map((part) => { const y = H - B - part * (H - B - T); return <g key={part}><line x1={L} x2={W - R} y1={y} y2={y} stroke="var(--border-subtle)" /><text x={L - 8} y={y + 4} textAnchor="end" {...TEXT}>{ms(plot.back(part), 2)}</text></g>; })}
        <text x={L} y={H - 8} {...TEXT}>Message {(from + 1).toLocaleString('en-US')}</text><text x={W - R} y={H - 8} textAnchor="end" {...TEXT}>{(from + shown.length).toLocaleString('en-US')}</text>
        <polyline points={dots.map((d) => `${d.x.toFixed(1)},${d.y.toFixed(1)}`).join(' ')} fill="none" stroke="var(--primary)" strokeWidth={dots.length > 400 ? 1.2 : 2} strokeLinejoin="round" />
        {dots.filter((d) => d.slow || dots.length <= 150).map((d) => <circle key={d.i} cx={d.x} cy={d.y} r="3.5" fill={d.slow ? 'var(--bad)' : 'var(--card)'} stroke={d.slow ? 'var(--bad)' : d.near ? 'var(--warn)' : 'var(--primary)'} strokeWidth="2" />)}
        {near && <g><line x1={near.x} x2={near.x} y1={T} y2={H - B} stroke="var(--text-muted)" strokeDasharray="2 3" /><circle cx={near.x} cy={near.y} r="5" fill="var(--primary)" stroke="var(--card)" strokeWidth="2" /></g>}
        {drag && <rect x={Math.min(drag.from, drag.to)} width={Math.abs(drag.to - drag.from)} y={T} height={H - B - T} fill="var(--primary)" opacity="0.12" />}
      </svg>
      <Figures items={[['Fastest', ms(plot.min)], ['90% are within', ms(plot.p90)], ['99% are within', ms(plot.p99)], ['Slowest', ms(plot.max)]]} />
    </div>
  );
}

/** How many messages took how long, with the average, the median and one standard deviation around the average. */
export function Spread({ values }) {
  const s = useMemo(() => {
    const sorted = Float64Array.from(values).sort();
    const mean = sorted.reduce((a, v) => a + v, 0) / (sorted.length || 1);
    const variance = sorted.reduce((a, v) => a + (v - mean) ** 2, 0) / (sorted.length || 1);
    // The slowest 1% would squeeze all others together, so they share the last bar.
    const top = Math.max(1, percentile(sorted, 99), mean + Math.sqrt(variance));
    const count = Math.min(24, Math.max(6, Math.ceil(Math.sqrt(sorted.length))));
    const bars = new Array(count).fill(0);
    for (const v of sorted) bars[Math.min(count - 1, Math.floor((v / top) * count))] += 1;
    return { mean, variance, sd: Math.sqrt(variance), median: percentile(sorted, 50), top, bars, most: Math.max(...bars), beyond: sorted.filter((v) => v > top).length };
  }, [values]);
  if (!values.length) return <Nothing>There is nothing to measure here.</Nothing>;
  const W = 400; const H = 210; const L = 12; const R = 12; const T = 26; const B = 26;
  const x = (v) => L + (Math.min(Math.max(v, 0), s.top) / s.top) * (W - L - R);
  const wide = (W - L - R) / s.bars.length;
  const left = s.mean < s.median;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Spread of ${values.length} values around an average of ${ms(s.mean)}`} className="block h-auto w-full">
        <rect x={x(s.mean - s.sd)} width={x(s.mean + s.sd) - x(s.mean - s.sd)} y={T} height={H - B - T} fill="var(--primary)" opacity="0.06" />
        {s.bars.map((n, i) => n > 0 && <rect key={i} x={L + i * wide + 1} width={wide - 2} y={H - B - Math.max(2, (n / s.most) * (H - B - T - 8))} height={Math.max(2, (n / s.most) * (H - B - T - 8))} rx="2" fill="var(--shade-3)"><title>{`${n} from ${ms((i / s.bars.length) * s.top)} to ${i === s.bars.length - 1 && s.beyond ? 'the slowest' : ms(((i + 1) / s.bars.length) * s.top)}`}</title></rect>)}
        {[[s.mean, 'Average', left], [s.median, 'Median', !left]].map(([v, name, end]) => <g key={name}><line x1={x(v)} x2={x(v)} y1={T - 8} y2={H - B} stroke="var(--foreground)" strokeWidth="1.5" strokeDasharray={name === 'Median' ? '4 3' : undefined} /><text x={x(v) + (end ? -4 : 4)} y={T - 10} textAnchor={end ? 'end' : 'start'} fontSize="11" fontWeight="600" fill="var(--foreground)">{name}</text></g>)}
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="var(--border)" />
        {[0, 0.5, 1].map((part) => <text key={part} x={L + part * (W - L - R)} y={H - 9} textAnchor={['start', 'middle', 'end'][part * 2]} {...TEXT} fontSize="11">{ms(part * s.top, 2)}{part === 1 && s.beyond ? ' or more' : ''}</text>)}
      </svg>
      <Figures items={[['Average', ms(s.mean)], ['Median', ms(s.median)], ['Standard deviation', ms(s.sd)], ['Variance', `${(s.variance / 1e6).toFixed(4)} ms²`]]} />
    </div>
  );
}

/** Which share of the messages was done within which time. */
export function Percentiles({ values }) {
  const p = useMemo(() => {
    const sorted = Float64Array.from(values).sort();
    return { top: Math.max(1, percentile(sorted, 99.9) * 1.05), line: Array.from({ length: 101 }, (_, i) => [i, percentile(sorted, i)]), marks: [50, 90, 95, 99].map((n) => [n, percentile(sorted, n)]) };
  }, [values]);
  if (!values.length) return <Nothing>There is nothing to measure here.</Nothing>;
  const W = 400; const H = 210; const L = 40; const R = 14; const T = 14; const B = 26;
  const x = (v) => L + (Math.min(v, p.top) / p.top) * (W - L - R);
  const y = (part) => H - B - (part / 100) * (H - B - T);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Half of the values are within ${ms(p.marks[0][1])}, 99% within ${ms(p.marks[3][1])}`} className="block h-auto w-full">
        {[0, 25, 50, 75, 100].map((part) => <g key={part}><line x1={L} x2={W - R} y1={y(part)} y2={y(part)} stroke="var(--border-subtle)" /><text x={L - 6} y={y(part) + 4} textAnchor="end" {...TEXT} fontSize="11">{part}%</text></g>)}
        <polyline points={p.line.map(([part, v]) => `${x(v).toFixed(1)},${y(part).toFixed(1)}`).join(' ')} fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinejoin="round" />
        {p.marks.map(([part, v]) => <circle key={part} cx={x(v)} cy={y(part)} r="4" fill="var(--card)" stroke="var(--primary)" strokeWidth="2"><title>{`${part}% are within ${ms(v)}`}</title></circle>)}
        {[0, 0.5, 1].map((part) => <text key={part} x={L + part * (W - L - R)} y={H - 8} textAnchor={['start', 'middle', 'end'][part * 2]} {...TEXT} fontSize="11">{ms(part * p.top, 2)}</text>)}
      </svg>
      <Figures items={p.marks.map(([part, v]) => [`${part}% are within`, ms(v)])} />
    </div>
  );
}
