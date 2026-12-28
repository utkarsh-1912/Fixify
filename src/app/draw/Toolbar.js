'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, Circle, CornerDownRight, Cylinder, Diamond, Download, Eraser, Grid3x3, Maximize2, MousePointer2, MoveHorizontal, Palette, Pencil, Redo2, Shapes, Spline, Square, SquareRoundCorner, Trash2, Type, Undo2, X } from 'lucide-react';
import { INK } from '@/lib/board';

const Dashes = (props) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" {...props}><path d="M3 12h3.5M10.25 12h3.5M17.5 12H21" /></svg>;

const SHAPE_KINDS = [['rect', 'Rectangle', Square], ['round', 'Rounded rectangle', SquareRoundCorner], ['ellipse', 'Ellipse', Circle], ['diamond', 'Diamond', Diamond], ['cylinder', 'Cylinder', Cylinder]];
const ARROW_KINDS = [['straight', 'Arrow', ArrowRight], ['elbow', 'Elbow', CornerDownRight], ['curve', 'Curved', Spline], ['both', 'Two-way', MoveHorizontal], ['dashed', 'Dashed', Dashes]];
const COLORS = [[INK, 'Black or white'], ['#64748b', 'Slate'], ['#2563eb', 'Blue'], ['#16a34a', 'Green'], ['#d97706', 'Amber'], ['#dc2626', 'Red']];

const face = (active) => `fx-tab !px-2.5 ${active ? 'active' : ''}`;

function Tool({ icon: Icon, label, shortcut, active, onClick }) {
  return <button type="button" title={`${label} (${shortcut})`} aria-label={label} aria-pressed={active} onClick={onClick} className={face(active)}><Icon className="h-4 w-4" aria-hidden="true" /><span className="max-xl:hidden">{label}</span></button>;
}

/** A tool with variants: a click picks the tool and opens the list. */
function ToolMenu({ icon: Icon, label, shortcut, active, kinds, kind, onPick }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    ref.current.querySelector('[aria-checked=true]')?.focus();
    const away = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [open]);
  const onKeyDown = (e) => {
    if (!open) return;
    if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); ref.current.querySelector('button').focus(); }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const list = [...ref.current.querySelectorAll('[role=menuitemradio]')];
    list[(list.indexOf(document.activeElement) + step + list.length) % list.length].focus();
  };
  return (
    <div ref={ref} className="relative" onKeyDown={onKeyDown}>
      <button type="button" title={`${label} (${shortcut})`} aria-label={label} aria-pressed={active} aria-haspopup="menu" aria-expanded={open} onClick={() => { onPick(kind); setOpen(!open); }} className={face(active)}>
        <Icon className="h-4 w-4" aria-hidden="true" /><span className="max-xl:hidden">{label}</span><ChevronDown className="h-3 w-3 opacity-60" aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" aria-label={label} className="absolute left-0 top-full z-30 mt-1.5 w-48 rounded-xl border border-[var(--border)] bg-[var(--card)] p-1 shadow-xl">
          {kinds.map(([id, name, KindIcon]) => (
            <button key={id} type="button" role="menuitemradio" aria-checked={kind === id} onClick={() => { onPick(id); setOpen(false); }} className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-[var(--card-hover)] ${kind === id ? 'bg-[var(--primary-faint)] font-medium' : ''}`}><KindIcon className="h-4 w-4 shrink-0" aria-hidden="true" />{name}</button>
          ))}
        </div>
      )}
    </div>
  );
}

const Line = () => <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-[var(--border)]" />;

/**
 * Tools, then the style of what is selected or drawn next, then what can be done with the board.
 * `style` is { color, ink, size, font?, dash }: `font` for text (in pixels), `dash` undefined where dashes make no sense.
 */
export default function Toolbar({ tool, shape, arrow, onTool, style, onStyle, canUndo, canRedo, onUndo, onRedo, empty, grid, onGrid, onClear, onSave, fullscreen, onFullscreen }) {
  const custom = !COLORS.some(([value]) => value === style.color);
  const shown = style.color === INK ? style.ink : style.color;
  return (
    <div role="toolbar" aria-label="Drawing tools" className="flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b border-[var(--border)] bg-[var(--card)] px-2 py-1.5 text-xs">
      <div role="group" aria-label="Tool" className="fx-tab-group w-fit">
        <Tool icon={MousePointer2} label="Select" shortcut="V" active={tool === 'select'} onClick={() => onTool('select')} />
        <Tool icon={Pencil} label="Pen" shortcut="P" active={tool === 'pen'} onClick={() => onTool('pen')} />
        <ToolMenu icon={Shapes} label="Shapes" shortcut="S" active={tool === 'shape'} kinds={SHAPE_KINDS} kind={shape} onPick={(kind) => onTool('shape', kind)} />
        <ToolMenu icon={ArrowRight} label="Arrows" shortcut="A" active={tool === 'arrow'} kinds={ARROW_KINDS} kind={arrow} onPick={(kind) => onTool('arrow', kind)} />
        <Tool icon={Type} label="Text" shortcut="T" active={tool === 'text'} onClick={() => onTool('text')} />
        <Tool icon={Eraser} label="Eraser" shortcut="E" active={tool === 'eraser'} onClick={() => onTool('eraser')} />
      </div>
      <div role="group" aria-label="Color" className="flex items-center gap-1">
        {COLORS.map(([value, name]) => (
          <button key={value} type="button" aria-pressed={style.color === value} aria-label={name} title={name} onClick={() => onStyle({ color: value })} className="flex h-6 w-6 cursor-pointer items-center justify-center">
            <span className={`h-4 w-4 rounded-full ${style.color === value ? 'ring-2 ring-[var(--foreground)] ring-offset-2 ring-offset-[var(--card)]' : ''}`} style={{ background: value === INK ? 'var(--foreground)' : value }} />
          </button>
        ))}
        <label title="Custom color" className="relative ml-0.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full focus-within:outline-2 focus-within:outline-[var(--primary)]">
          {custom ? <span className="h-4 w-4 rounded-full ring-2 ring-[var(--foreground)] ring-offset-2 ring-offset-[var(--card)]" style={{ background: shown }} /> : <Palette className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />}
          <input type="color" aria-label="Custom color" value={shown} onChange={(e) => onStyle({ color: e.target.value })} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </label>
      </div>
      <label className={`flex items-center gap-1.5 text-[var(--text-muted)] ${tool === 'eraser' ? 'invisible' : ''}`}>
        Size
        <input type="range" min="1" max="24" value={style.size} onChange={(e) => onStyle({ size: Number(e.target.value) })} className="w-16 xl:w-20" />
        <span aria-hidden="true" className="hidden h-6 w-6 items-center justify-center sm:flex">{style.font ? <Type className="h-4 w-4" /> : <span className="rounded-full" style={{ width: style.size, height: style.size, background: shown }} />}</span>
        <output className="w-9 font-mono tabular-nums">{Math.round(style.font || style.size)}px</output>
      </label>
      <button type="button" aria-pressed={Boolean(style.dash)} disabled={style.dash === undefined} title="Dashed line" aria-label="Dashed line" onClick={() => onStyle({ dash: !style.dash })} className={`fx-icon-btn ${style.dash ? 'bg-[var(--shade-5)] !text-[var(--foreground)]' : ''}`}><Dashes /></button>
      <div className="ml-auto flex items-center">
        <button type="button" onClick={onUndo} disabled={!canUndo} className="fx-icon-btn" title="Undo (Ctrl+Z)" aria-label="Undo"><Undo2 aria-hidden="true" /></button>
        <button type="button" onClick={onRedo} disabled={!canRedo} className="fx-icon-btn" title="Redo (Ctrl+Y)" aria-label="Redo"><Redo2 aria-hidden="true" /></button>
        <Line />
        <button type="button" aria-pressed={grid} onClick={onGrid} className={`fx-icon-btn ${grid ? 'bg-[var(--shade-5)] !text-[var(--foreground)]' : 'opacity-60'}`} title={grid ? 'Hide the dots' : 'Show the dots'} aria-label="Dots"><Grid3x3 aria-hidden="true" /></button>
        <button type="button" onClick={onClear} disabled={empty} className="fx-icon-btn hover:text-bad" title="Clear the board" aria-label="Clear the board"><Trash2 aria-hidden="true" /></button>
        <button type="button" onClick={onSave} disabled={empty} className="fx-icon-btn" title="Save as an image" aria-label="Save as an image"><Download aria-hidden="true" /></button>
        <button type="button" onClick={onFullscreen} className="fx-icon-btn" title={fullscreen ? 'Exit full screen (Esc)' : 'Full screen'} aria-label={fullscreen ? 'Exit full screen' : 'Full screen'}>{fullscreen ? <X aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}</button>
      </div>
    </div>
  );
}
