'use client';

import { forwardRef, useEffect, useRef } from 'react';
import { gapText } from '@/lib/flowDiagram';

const LANE = 126; // the least width of one party, in pixels
const TIME = 92;

/** One line per party and one arrow per message. `current` is the message playback is on; later ones fade. */
const SequenceView = forwardRef(function SequenceView({ parties, messages, selected, onSelect, current = -1 }, ref) {
  const list = useRef(null);
  useEffect(() => {
    if (current >= 0) list.current?.children[current]?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  const n = parties.length;
  const center = (p) => ((parties.indexOf(p) + 0.5) / n) * 100;
  return (
    <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-[var(--border)] bg-[var(--card)]">
      <div ref={ref} className="bg-[var(--card)]" style={{ minWidth: TIME + n * LANE }}>
        <div className="sticky top-0 z-10 flex border-b border-[var(--border)] bg-[var(--card)]">
          <span className="shrink-0 self-center pl-3 text-xs text-[var(--text-muted)]" style={{ width: TIME }}>Time (UTC)</span>
          <div className="grid flex-1" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
            {parties.map((p) => <span key={p} title={p} className="mx-2 my-2 truncate rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-center text-xs font-semibold">{p}</span>)}
          </div>
        </div>
        <ol ref={list} aria-label="Messages">
          {messages.map((m, i) => {
            const a = center(m.from), b = center(m.to);
            const self = m.from === m.to;
            const right = b > a;
            const bad = m.rejected || m.errors.length > 0;
            const color = bad ? 'var(--bad)' : 'var(--primary)';
            const gap = gapText(messages[i - 1]?.ms, m.ms);
            return (
              <li key={m.i} className={`transition-opacity ${current >= 0 && i > current ? 'opacity-25' : ''}`}>
                <button type="button" onClick={() => onSelect(m)} aria-pressed={selected === m.i} aria-label={`${m.name} from ${m.from} to ${m.to}${m.detail ? `, ${m.detail}` : ''}${m.errors.length ? ', has errors' : ''}`}
                  className={`flex w-full cursor-pointer text-left hover:bg-[var(--card-hover)] ${selected === m.i || current === i ? 'bg-[var(--primary-faint)]' : ''}`}>
                  <span className="flex shrink-0 flex-col justify-center pl-3 font-mono text-xs" style={{ width: TIME }}>
                    <span className="truncate">{m.time.slice(0, 12) || `Line ${m.line}`}</span>
                    {gap && <span className="text-[var(--text-muted)]">{gap}</span>}
                  </span>
                  <span className="relative block h-14 flex-1">
                    {parties.map((p) => <span key={p} className="absolute inset-y-0 border-l border-dashed border-[var(--border)]" style={{ left: `${center(p)}%` }} />)}
                    <span className="absolute top-1.5 flex flex-col text-center text-xs leading-tight" style={self ? { left: `calc(${a}% + 0.75rem)`, width: `${90 / n / 2}%` } : { left: `${Math.min(a, b)}%`, width: `${Math.abs(b - a)}%` }}>
                      <span className="mx-3 truncate font-semibold" style={bad ? { color } : undefined}>{m.name}</span>
                    </span>
                    {self
                      ? <span className="absolute top-7 h-2 w-2 -translate-x-1/2 rounded-full" style={{ left: `${a}%`, background: color }} />
                      : <span className="absolute top-7 h-px" style={{ left: `${Math.min(a, b)}%`, width: `${Math.abs(b - a)}%`, background: color }}>
                          <svg viewBox="0 0 8 10" className="absolute -top-[4.5px] h-2.5 w-2" style={right ? { right: 0 } : { left: 0, transform: 'scaleX(-1)' }} aria-hidden="true"><path d="M0 0 8 5 0 10z" fill={color} /></svg>
                        </span>}
                    <span className="absolute top-8 block truncate px-2.5 text-center text-xs text-[var(--text-muted)]" title={m.detail} style={self ? { left: `${a}%`, width: `${100 / n / 2}%` } : { left: `${Math.min(a, b)}%`, width: `${Math.abs(b - a)}%` }}>{m.detail}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
});

export default SequenceView;
