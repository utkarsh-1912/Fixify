'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { CONTINENTS, getSolarSubpoint, isPointInDaylight, projectPoint } from '@/lib/marketHours';

const C = 300; // centre of the drawing
const R = 250;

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
  const [center, setCenter] = useState(20);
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
    setPaused(true);
  }, [selected]);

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
    const width = m.name.length * 7.4 + 20;
    const places = [[p.x + 11, p.y], [p.x - 11 - width, p.y], [p.x - width / 2, p.y - 22], [p.x - width / 2, p.y + 22]].map(([x, y]) => ({ x, y, width }));
    const free = (box) =>
      !named.some((n) => Math.abs(n.y - box.y) < 26 && n.x < box.x + width + 4 && box.x < n.x + n.width + 4) &&
      !dots.some((d) => d !== dot && Math.abs(d.p.y - box.y) < 19 && d.p.x > box.x - 7 && d.p.x < box.x + width + 7);
    const box = places.find(free) || (weight(dot) ? null : places[0]); // the chosen one is always named
    if (box) named.push({ m, p, ...box });
  }

  return (
    <div className="relative flex h-full items-center justify-center">
      <svg
        viewBox="0 0 600 600"
        role="group"
        aria-label="Globe with the exchanges"
        className="w-full max-w-[27rem] cursor-grab touch-pan-y select-none active:cursor-grabbing"
        onPointerDown={(e) => { drag.current = e.clientX; setPaused(true); }}
        onPointerMove={(e) => {
          if (drag.current === null) return;
          const moved = e.clientX - drag.current;
          drag.current = e.clientX;
          setCenter((c) => c - moved * 0.35);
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
              {open && <circle cx={p.x} cy={p.y} r="12" fill="var(--primary)" opacity="0.2" className="motion-safe:animate-pulse" />}
              <circle cx={p.x} cy={p.y} r="6" fill={open ? 'var(--primary)' : 'var(--card)'} stroke="var(--primary)" strokeWidth="2" />
            </g>
          );
        })}
        {named.toReversed().map(({ m, p, x, y, width }) => {
          const open = m.status === 'regular';
          return (
            <g key={m.id} opacity={p.edgeOpacity} className="cursor-pointer" onClick={() => onSelect(m)} suppressHydrationWarning>
              <rect x={x} y={y - 12} width={width} height="24" rx="12" fill={open ? 'var(--primary)' : 'var(--card)'} stroke="var(--primary-border)" />
              <text x={x + width / 2} y={y + 4.5} textAnchor="middle" fontSize="12.5" fontWeight="600" fill={open ? 'var(--card)' : 'var(--foreground)'}>{m.name}</text>
            </g>
          );
        })}
      </svg>
      <button type="button" onClick={() => setPaused(!paused)} aria-label={paused ? 'Turn the globe' : 'Stop the globe'} className="fx-btn-secondary absolute bottom-0 right-0">
        {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
      </button>
    </div>
  );
}
