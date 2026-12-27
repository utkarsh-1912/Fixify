'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { printable } from '@/lib/binaryView';

const PAGE = 4096; // bytes drawn at once
const hex = (n, width) => n.toString(16).toUpperCase().padStart(width, '0');
const SELECTED = 'bg-[var(--primary)] text-[var(--background)]';

/** The message as one bar: a piece per field, as wide as its bytes. */
export function FieldBar({ rows, selected, hovered, onHover, onSelect }) {
  const pieces = rows.map((row, index) => ({ row, index })).filter(({ row }) => row.size > 0 && row.status !== 'error');
  if (!pieces.length || pieces.length > 120) return null;
  return (
    <div className="flex h-9 gap-0.5 overflow-hidden rounded-lg" role="group" aria-label="Fields in the order they are sent" onMouseLeave={() => onHover(null)}>
      {pieces.map(({ row, index }, i) => (
        <button
          key={index} type="button" aria-pressed={selected === index} title={`${row.name}, ${row.size} ${row.size === 1 ? 'byte' : 'bytes'}`} aria-label={row.name}
          onMouseEnter={() => onHover(index)} onClick={() => onSelect(index)} style={{ flexGrow: row.size }}
          className={`min-w-1 basis-0 cursor-pointer truncate px-1 text-xs font-medium first:rounded-l-lg last:rounded-r-lg ${selected === index ? SELECTED : hovered === index ? 'bg-[var(--shade-4)]' : i % 2 ? 'bg-[var(--shade-5)]' : 'bg-[var(--card-hover)]'}`}
        >
          {row.size > 3 ? row.name.replace('Header: ', '') : ''}
        </button>
      ))}
    </div>
  );
}

/** Offsets, bytes and text side by side. A click selects the field a byte belongs to; a double click edits the byte. */
export default function HexView({ bytes, owners, selected, hovered, onHover, onSelect, onByte }) {
  const box = useRef(null);
  const [columns, setColumns] = useState(16);
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState(null); // { index, text }

  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setColumns(entry.contentRect.width < 610 ? 8 : 16));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);

  const pages = Math.max(1, Math.ceil(bytes.length / PAGE));
  const current = Math.min(page, pages - 1);
  const start = current * PAGE;
  const end = Math.min(bytes.length, start + PAGE);
  const lines = [];
  for (let at = start; at < end; at += columns) lines.push(at);

  const indexOf = (e) => {
    const cell = e.target.closest?.('[data-byte]');
    return cell ? Number(cell.dataset.byte) : null;
  };
  const ownerOf = (index) => (index === null || owners[index] < 0 ? null : owners[index]);
  const save = () => {
    if (editing && /^[0-9a-f]{1,2}$/i.test(editing.text)) onByte(editing.index, parseInt(editing.text, 16));
    setEditing(null);
  };
  const look = (index) => {
    const owner = owners[index];
    if (owner < 0) return 'text-[var(--text-muted)]';
    if (owner === selected) return SELECTED;
    if (owner === hovered) return 'bg-[var(--shade-4)]';
    return owner % 2 ? 'bg-[var(--shade-5)]' : '';
  };

  return (
    <div ref={box} className="space-y-2">
      <div
        className="max-h-80 overflow-auto font-mono text-[13px] leading-7" onMouseLeave={() => onHover(null)}
        onMouseOver={(e) => onHover(ownerOf(indexOf(e)))}
        onClick={(e) => { const owner = ownerOf(indexOf(e)); if (owner !== null) onSelect(owner); }}
        onDoubleClick={(e) => { const index = indexOf(e); if (index !== null) setEditing({ index, text: hex(bytes[index], 2) }); }}
      >
        {lines.map((at) => {
          const line = Array.from({ length: columns }, (_, i) => at + i);
          return (
            <div key={at} className="flex items-center gap-3 whitespace-nowrap">
              <span className="w-10 shrink-0 select-none text-xs text-[var(--text-muted)]">{hex(at, 4)}</span>
              <span className="grid flex-1" style={{ gridTemplateColumns: `repeat(${columns}, minmax(1.5rem, 1fr))` }}>
                {line.map((index) => index >= end ? <span key={index} /> : editing?.index === index ? (
                  <input
                    key={index} autoFocus maxLength={2} aria-label={`Byte ${index}`} value={editing.text} onFocus={(e) => e.target.select()}
                    onChange={(e) => setEditing({ index, text: e.target.value })} onBlur={save}
                    onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') { e.preventDefault(); setEditing(null); } }}
                    className="w-full min-w-0 rounded border border-[var(--primary)] bg-[var(--card)] text-center outline-none"
                  />
                ) : <span key={index} data-byte={index} className={`cursor-pointer text-center ${look(index)}`}>{hex(bytes[index], 2)}</span>)}
              </span>
              <span className="grid shrink-0 text-xs" style={{ gridTemplateColumns: `repeat(${columns}, 0.55rem)` }} aria-hidden="true">
                {line.map((index) => index >= end ? <span key={index} /> : <span key={index} data-byte={index} className={`cursor-pointer text-center leading-7 ${look(index)}`}>{printable(bytes[index])}</span>)}
              </span>
            </div>
          );
        })}
      </div>
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
        <span>Click a byte to see its field. Double-click to change it.</span>
        {pages > 1 && (
          <span className="flex items-center gap-1.5">
            Bytes {start.toLocaleString('en-US')} to {(end - 1).toLocaleString('en-US')} of {bytes.length.toLocaleString('en-US')}
            <button type="button" title="Previous bytes" aria-label="Previous bytes" disabled={!current} onClick={() => setPage(current - 1)} className="fx-icon-btn"><ChevronLeft aria-hidden="true" /></button>
            <button type="button" title="Next bytes" aria-label="Next bytes" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="fx-icon-btn"><ChevronRight aria-hidden="true" /></button>
          </span>
        )}
      </div>
    </div>
  );
}
