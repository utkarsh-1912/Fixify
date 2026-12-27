'use client';

import { useMemo, useState } from 'react';

const W = 800;
const H = 300;
const L = 64;
const R = 16;
const T = 14;
const B = 34;
const nums = (list = []) => list.filter((v) => v !== null && v !== undefined);

/** Where the averages crossed or RSI passed a limit: [{ i, buy, label }]. */
function markersOf(history, arrays, config) {
  const { smaShort = [], smaLong = [], rsi = [] } = arrays;
  const out = [];
  for (let i = 1; i < history.length; i++) {
    if (config.activeAlgos.rsi && rsi[i] != null && rsi[i - 1] != null) {
      if (rsi[i - 1] > config.rsiOversold && rsi[i] <= config.rsiOversold) out.push({ i, buy: true, label: 'RSI became oversold' });
      else if (rsi[i - 1] < config.rsiOverbought && rsi[i] >= config.rsiOverbought) out.push({ i, buy: false, label: 'RSI became overbought' });
    }
    if (config.activeAlgos.sma && [smaShort[i], smaLong[i], smaShort[i - 1], smaLong[i - 1]].every((v) => v != null)) {
      if (smaShort[i - 1] <= smaLong[i - 1] && smaShort[i] > smaLong[i]) out.push({ i, buy: true, label: 'Short average rose above the long one' });
      else if (smaShort[i - 1] >= smaLong[i - 1] && smaShort[i] < smaLong[i]) out.push({ i, buy: false, label: 'Short average fell below the long one' });
    }
  }
  return out;
}

/** Prices, RSI or MACD of one symbol. Point at a day to read its values. */
export default function PriceChart({ mode, details, config, money }) {
  const { history, signals } = details;
  const [at, setAt] = useState(null);

  const plot = useMemo(() => {
    const arrays = signals.historyArrays || {};
    const { bb = {}, macd = {} } = arrays;
    const on = config.activeAlgos;
    const lines = [];
    let area = null;
    let bars = null;
    let levels = [];
    let marks = [];
    let min;
    let max;
    if (mode === 'price') {
      if (on.bb && bb.upper) { area = [bb.upper, bb.lower]; lines.push(['Upper band', bb.upper, 'var(--shade-4)', '3 3'], ['Lower band', bb.lower, 'var(--shade-4)', '3 3']); }
      if (on.sma && arrays.smaShort) lines.push([`Average of ${config.smaShortPeriod} days`, arrays.smaShort, 'var(--shade-2)', '6 3'], [`Average of ${config.smaLongPeriod} days`, arrays.smaLong, 'var(--shade-3)']);
      lines.push(['Close', history.map((h) => h.close), 'var(--primary)', null, 2]);
      const rec = signals.tooShort ? null : signals.recommendation;
      if (rec) levels = [['Target', rec.tp, 'var(--ok)'], ['Stop', rec.sl, 'var(--bad)']];
      const all = [...lines.flatMap(([, v]) => nums(v)), ...levels.map((l) => l[1])];
      min = Math.min(...all) * 0.995;
      max = Math.max(...all) * 1.005;
      marks = markersOf(history, arrays, config);
    } else if (mode === 'rsi') {
      lines.push(['RSI', arrays.rsi || [], 'var(--primary)', null, 2]);
      levels = [['Overbought', config.rsiOverbought, 'var(--bad)'], ['Oversold', config.rsiOversold, 'var(--ok)']];
      min = 0;
      max = 100;
    } else {
      bars = macd.histogram || [];
      lines.push(['MACD', macd.macdLine || [], 'var(--primary)', null, 1.5], ['Signal', macd.signalLine || [], 'var(--shade-3)', '4 3', 1.5]);
      const size = Math.max(0.01, ...[...lines.flatMap(([, v]) => nums(v)), ...nums(bars)].map(Math.abs)) * 1.1;
      min = -size;
      max = size;
      levels = [['', 0, 'var(--border)']];
    }
    return { lines, area, bars, levels, marks, min, max };
  }, [mode, history, signals, config]);

  const last = Math.max(1, history.length - 1);
  const x = (i) => L + (i / last) * (W - L - R);
  const y = (v) => H - B - ((v - plot.min) / Math.max(1e-9, plot.max - plot.min)) * (H - B - T);
  const path = (values) => values.map((v, i) => (v == null ? '' : `${x(i).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean).join(' ');
  const show = (v) => (v == null ? 'none' : mode === 'price' ? money(v) : v.toFixed(mode === 'rsi' ? 1 : 3));
  const point = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.round((((e.clientX - box.left) / box.width) * W - L) / (W - L - R) * last);
    setAt(i >= 0 && i < history.length ? i : null);
  };
  const days = [0, 0.2, 0.4, 0.6, 0.8, 1].map((part) => Math.round(part * last));
  const mark = at !== null && plot.marks.find((m) => m.i === at);

  if (signals.tooShort && mode !== 'price') return <p className="py-10 text-center text-sm text-[var(--text-muted)]">There are too few days to draw this. Choose a longer history.</p>;
  return (
    <div>
      <p className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-[var(--text-muted)]" aria-live="off">
        <span className="font-semibold text-[var(--foreground)]">{history[at ?? last]?.date}</span>
        {plot.lines.map(([name, values, color, dash]) => <span key={name} className="flex items-center gap-1.5"><svg width="16" height="4" aria-hidden="true"><line x2="16" y1="2" y2="2" stroke={color} strokeWidth="2" strokeDasharray={dash || undefined} /></svg>{name} <span className="tabular-nums text-[var(--foreground)]">{show(values[at ?? last])}</span></span>)}
        {mark && <span className={mark.buy ? 'text-ok' : 'text-bad'}>{mark.label}</span>}
      </p>
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${mode === 'price' ? 'Price' : mode === 'rsi' ? 'RSI' : 'MACD'} chart from ${history[0].date} to ${history[last]?.date}`} onPointerMove={point} onPointerLeave={() => setAt(null)} className="block h-auto w-full min-w-[34rem] cursor-crosshair">
          {[0, 0.25, 0.5, 0.75, 1].map((part) => { const v = plot.min + part * (plot.max - plot.min); return <g key={part}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--border-subtle)" /><text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--text-muted)">{mode === 'price' ? money(v) : v.toFixed(mode === 'rsi' ? 0 : 2)}</text></g>; })}
          {days.map((i, k) => <text key={k} x={x(i)} y={H - 12} textAnchor={k === 0 ? 'start' : k === 5 ? 'end' : 'middle'} fontSize="11" fill="var(--text-muted)">{history[i]?.date}</text>)}
          {plot.area && <polygon points={`${path(plot.area[0])} ${path(plot.area[1]).split(' ').reverse().join(' ')}`} fill="var(--primary)" opacity="0.05" />}
          {plot.bars?.map((v, i) => v != null && <rect key={i} x={x(i) - 1.5} width="3" y={Math.min(y(0), y(v))} height={Math.abs(y(0) - y(v))} fill={v >= 0 ? 'var(--shade-3)' : 'var(--shade-4)'} />)}
          {plot.levels.map(([name, v, color]) => <g key={name}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={color} strokeDasharray={name ? '5 4' : undefined} />{name && <text x={W - R - 4} y={y(v) - 5} textAnchor="end" fontSize="11" fontWeight="600" fill={color}>{name} {mode === 'price' ? money(v) : v}</text>}</g>)}
          {plot.lines.map(([name, values, color, dash, width]) => <polyline key={name} points={path(values)} fill="none" stroke={color} strokeWidth={width || 1.2} strokeDasharray={dash || undefined} strokeLinejoin="round" />)}
          {plot.marks.map((m) => { const px = x(m.i); const py = y(history[m.i].close) + (m.buy ? 9 : -9); const s = m.buy ? -1 : 1; return <path key={`${m.i}${m.label}`} d={`M${px} ${py + s * 5}l5 ${-s * 9}h-10z`} fill={m.buy ? 'var(--ok)' : 'var(--bad)'}><title>{`${history[m.i].date}: ${m.label}`}</title></path>; })}
          {at !== null && <g><line x1={x(at)} x2={x(at)} y1={T} y2={H - B} stroke="var(--text-muted)" strokeDasharray="2 3" />{plot.lines.map(([name, values, color]) => values[at] != null && <circle key={name} cx={x(at)} cy={y(values[at])} r="3.5" fill="var(--card)" stroke={color} strokeWidth="2" />)}</g>}
        </svg>
      </div>
    </div>
  );
}
