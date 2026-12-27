'use client';

import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, Square } from 'lucide-react';

const SPEEDS = [['2000', 'Slow'], ['1000', 'Normal'], ['400', 'Fast']];

/** Steps through a diagram. `step` is -1 when stopped, otherwise the item it is on. */
export default function Player({ count, noun, step, onStep, playing, onPlaying, speed, onSpeed }) {
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => (step + 1 < count ? onStep(step + 1) : onPlaying(false)), step === -1 ? 0 : Number(speed));
    return () => clearTimeout(timer);
  }, [playing, step, count, speed, onStep, onPlaying]);

  const go = (to) => { onPlaying(false); onStep(to); };
  return (
    <div role="group" aria-label="Playback" className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--card)] px-2 py-1">
      <button type="button" className="fx-icon-btn" title="Previous step" aria-label="Previous step" disabled={step <= 0} onClick={() => go(step - 1)}><ChevronLeft className="h-4 w-4" /></button>
      <button type="button" className="fx-icon-btn" title={playing ? 'Pause' : 'Play'} aria-label={playing ? 'Pause' : 'Play'} disabled={!count} onClick={() => { if (!playing && step >= count - 1) onStep(-1); onPlaying(!playing); }}>
        {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
      </button>
      <button type="button" className="fx-icon-btn" title="Next step" aria-label="Next step" disabled={step >= count - 1} onClick={() => go(step + 1)}><ChevronRight className="h-4 w-4" /></button>
      <button type="button" className="fx-icon-btn" title="Stop" aria-label="Stop" disabled={step === -1} onClick={() => go(-1)}><Square className="h-3.5 w-3.5" /></button>
      <span className="px-2 text-xs tabular-nums text-[var(--text-muted)]" role="status">{step === -1 ? `${count} ${noun}` : `${step + 1} of ${count}`}</span>
      <select aria-label="Playback speed" value={speed} onChange={(e) => onSpeed(e.target.value)} className="fx-input ml-auto cursor-pointer !w-auto !py-1 text-xs">
        {SPEEDS.map(([ms, name]) => <option key={ms} value={ms}>{name}</option>)}
      </select>
    </div>
  );
}
