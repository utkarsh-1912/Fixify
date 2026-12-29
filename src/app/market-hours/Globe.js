'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Pause, Play, Plus, RotateCcw } from 'lucide-react';
import { CONTINENTS, getSolarSubpoint, isPointInDaylight, projectPoint } from '@/lib/marketHours';

const C = 300; // centre of the drawing
const R = 250;
const ZOOMS = [1, 1.5, 2.25, 3.5];
const HOME = { center: 20, level: 0, shift: 0 };
const heightOf = (lat) => R * Math.sin((lat * Math.PI) / 180);

const inside = (pts, lat, lng) => {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [a, b] = pts[i];
    const [c, d] = pts[j];
    if (b > lng !== d > lng && lat < ((c - a) * (lng - b)) / (d - b) + a) hit = !hit;
  }
  return hit;
};

/** The land as an even grid of dots. */
const LAND = [];
for (let lat = -56; lat <= 80; lat += 2.7) {
  const step = 2.7 / Math.cos((lat * Math.PI) / 180);
  for (let lng = -180; lng < 180; lng += step) if (CONTINENTS.some(({ pts }) => inside(pts, lat, lng))) LAND.push([lat, lng]);
}

/** A turning globe: land dots are strong where it is day and faint where it is night. */
export default function Globe({ markets, time, selected, onSelect }) {
  const [center, setCenter] = useState(HOME.center);
  const [level, setLevel] = useState(HOME.level);
  const [shift, setShift] = useState(HOME.shift); // how far above the equator the view is centred
  const zoom = ZOOMS[level];
  const part = 1 / zoom; // of the globe that is in view
  const k = 1.4 * part; // marks and names keep their size on screen
  const reach = R * (1 - part);
  const up = Math.max(-reach, Math.min(reach, shift));
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(null);
  const drag = useRef(null);

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) setPaused(true);
  }, []);
  useEffect(() => {
    if (paused || hovered) return undefined;
    const timer = setInterval(() => !document.hidden && setCenter((c) => c - 0.3), 50);
    return () => clearInterval(timer);
  }, [paused, hovered]);
  useEffect(() => {
    if (!selected) return;
    setCenter(selected.lng);
    setShift(heightOf(selected.lat));
    setPaused(true);
  }, [selected]);

  // Zooming in looks at the chosen exchange, or at the northern cities where most exchanges are.
  const zoomTo = (next) => {
    if (level === 0 && next > 0) setShift(heightOf(selected?.lat ?? 38));
    setPaused(true);
    setLevel(next);
  };
  const reset = () => {
    setCenter(HOME.center);
    setShift(HOME.shift);
    setLevel(HOME.level);
  };

  const { sunLat, sunLng } = useMemo(() => getSolarSubpoint(time), [time]);
  const land = useMemo(() => {
    const paths = { day: '', night: '' };
    for (const [lat, lng] of LAND) {
      const p = projectPoint(lat, lng, center, C, C, R);
      if (p.visible) paths[isPointInDaylight(lat, lng, sunLat, sunLng) ? 'day' : 'night'] += `M${p.x.toFixed(1)} ${p.y.toFixed(1)}h0`;
    }
    return paths;
  }, [center, sunLat, sunLng]);

  const dots = markets.map((m) => ({ m, p: projectPoint(m.lat, m.lng, center, C, C, R) })).filter(({ p }) => p.visible);
  // The chosen exchange is named first, then the open and the large ones, as long as there is room.
  const named = [];
  const weight = ({ m }) => (m.id === hovered || m.id === selected?.id ? 0 : m.status === 'regular' ? 1 : 2);
  for (const dot of [...dots].sort((a, b) => weight(a) - weight(b))) {
    const { m, p } = dot;
    if (weight(dot) && !((m.tier === 'major' || m.status === 'regular') && p.cosC > 0.45)) continue;
    if (zoom > 1 && Math.abs(C - up - p.y) > C * part) continue;
    const width = (m.name.length * 7.4 + 20) * k;
    const places = [[p.x + 11 * k, p.y], [p.x - 11 * k - width, p.y], [p.x - width / 2, p.y - 22 * k], [p.x - width / 2, p.y + 22 * k]].map(([x, y]) => ({ x, y, width }));
    const free = (box) =>
      !named.some((n) => Math.abs(n.y - box.y) < 26 * k && n.x < box.x + width + 4 * k && box.x < n.x + n.width + 4 * k) &&
      !dots.some((d) => d !== dot && Math.abs(d.p.y - box.y) < 19 * k && d.p.x > box.x - 7 * k && d.p.x < box.x + width + 7 * k);
    const box = places.find(free) || (weight(dot) ? null : places[0]); // the chosen one is always named
    if (box) named.push({ m, p, ...box });
  }

  return (
    <div className="relative flex min-h-0 flex-1 items-center justify-center">
      <svg
        viewBox={`${C - C * part} ${C - up - C * part} ${600 * part} ${600 * part}`}
        role="group"
        aria-label="Globe with the exchanges"
        className={`w-full max-w-[21rem] cursor-grab select-none rounded-xl active:cursor-grabbing ${zoom > 1 ? 'touch-none' : 'touch-pan-y'}`}
        onPointerDown={(e) => { drag.current = [e.clientX, e.clientY]; setPaused(true); }}
        onPointerMove={(e) => {
          if (drag.current === null) return;
          const [x, y] = drag.current;
          drag.current = [e.clientX, e.clientY];
          setCenter((c) => c - (e.clientX - x) * 0.35 * part);
          if (zoom > 1) setShift(up + (e.clientY - y) * 1.8 * part);
        }}
        onPointerUp={() => { drag.current = null; }}
        onPointerLeave={() => { drag.current = null; }}
      >
        <circle cx={C} cy={C} r={R + 22} fill="none" stroke="var(--border)" strokeDasharray="1 7" strokeLinecap="round" strokeWidth="2" />
        <circle cx={C} cy={C} r={R} fill="var(--background)" stroke="var(--border)" />
        <path d={land.night} stroke="var(--shade-4)" strokeWidth="4.5" strokeLinecap="round" fill="none" suppressHydrationWarning />
        <path d={land.day} stroke="var(--shade-2)" strokeWidth="4.5" strokeLinecap="round" fill="none" suppressHydrationWarning />
        {dots.map(({ m, p }) => {
          const open = m.status === 'regular';
          return (
            <g key={m.id} opacity={p.edgeOpacity} className="cursor-pointer" onClick={() => onSelect(m)} onPointerEnter={() => setHovered(m.id)} onPointerLeave={() => setHovered(null)} suppressHydrationWarning>
              <title>{`${m.fullName}: ${m.label}`}</title>
              {open && <circle cx={p.x} cy={p.y} r={12 * k} fill="var(--primary)" opacity="0.2" className="motion-safe:animate-pulse" />}
              <circle cx={p.x} cy={p.y} r={6 * k} fill={open ? 'var(--primary)' : 'var(--card)'} stroke="var(--primary)" strokeWidth={2 * k} />
              {(m.status === 'pre' || m.status === 'post') && <path d={`M${p.x} ${p.y - 6 * k}A${6 * k} ${6 * k} 0 0 ${m.status === 'pre' ? 0 : 1} ${p.x} ${p.y + 6 * k}Z`} fill="var(--primary)" />}
            </g>
          );
        })}
        {named.toReversed().map(({ m, p, x, y, width }) => {
          const open = m.status === 'regular';
          return (
            <g key={m.id} opacity={p.edgeOpacity} className="cursor-pointer" onClick={() => onSelect(m)} suppressHydrationWarning>
              <rect x={x} y={y - 12 * k} width={width} height={24 * k} rx={6 * k} strokeWidth={k} fill={open ? 'var(--primary)' : 'var(--card)'} stroke="var(--primary-border)" />
              <text x={x + width / 2} y={y + 4.5 * k} textAnchor="middle" fontSize={12.5 * k} fontWeight="600" fill={open ? 'var(--card)' : 'var(--foreground)'}>{m.name}</text>
            </g>
          );
        })}
      </svg>
      <div role="group" aria-label="Globe controls" className="absolute bottom-0 right-0 flex flex-col">
        <button type="button" onClick={() => zoomTo(level + 1)} disabled={level === ZOOMS.length - 1} title="Zoom in" aria-label="Zoom in" className="fx-icon-btn"><Plus aria-hidden="true" /></button>
        <button type="button" onClick={() => zoomTo(level - 1)} disabled={level === 0} title="Zoom out" aria-label="Zoom out" className="fx-icon-btn"><Minus aria-hidden="true" /></button>
        <button type="button" onClick={reset} title="Reset the view" aria-label="Reset the view" className="fx-icon-btn"><RotateCcw aria-hidden="true" /></button>
        <button type="button" onClick={() => setPaused(!paused)} title={paused ? 'Resume rotation' : 'Pause rotation'} aria-label={paused ? 'Resume rotation' : 'Pause rotation'} className="fx-icon-btn">{paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}</button>
      </div>
    </div>
  );
}
