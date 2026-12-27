'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { bytesToHex, hexToBytes } from '@/lib/binaryCodec';
import { shownValue } from '@/lib/binaryView';

const name = (row) => row.name.replace('Header: ', '');

/** One field: what it says, where it is, and boxes to change its value or its bytes. Mount with a key per field and content. */
export default function FieldDetails({ row, bytes, isHeader, onValue, onBytes, onStep, onClose }) {
  const own = bytes.slice(row.offset, row.offset + row.size);
  const [value, setValue] = useState(row.raw);
  const [text, setText] = useState(bytesToHex(own, ' '));
  const [error, setError] = useState('');

  const apply = (change) => (e) => {
    e.preventDefault();
    try {
      setError('');
      change();
    } catch (err) {
      setError(err.message);
    }
  };
  const facts = [
    ['Tag', row.tag],
    ['Type', row.type],
    row.operator && ['Operator', row.operator],
    ['Position', row.size ? `Byte ${row.offset}${row.size > 1 ? ` to ${row.offset + row.size - 1}` : ''}` : 'Not sent'],
    ['Size', `${row.size} ${row.size === 1 ? 'byte' : 'bytes'}`],
  ].filter(Boolean);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1">
        <h2 className="min-w-0 flex-1 truncate font-semibold" title={name(row)}>{name(row)}</h2>
        <button type="button" title="Previous field" aria-label="Previous field" onClick={() => onStep(-1)} className="fx-icon-btn"><ChevronLeft aria-hidden="true" /></button>
        <button type="button" title="Next field" aria-label="Next field" onClick={() => onStep(1)} className="fx-icon-btn"><ChevronRight aria-hidden="true" /></button>
        <button type="button" title="Close details" aria-label="Close details" onClick={onClose} className="fx-icon-btn"><X aria-hidden="true" /></button>
      </div>
      <p className={`break-all text-2xl font-medium tracking-tight ${row.status === 'error' ? 'text-bad' : ''}`}>{row.status === 'error' ? 'Past the end of the message' : shownValue(row) || 'Empty'}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        {facts.map(([label, fact]) => <div key={label} className="contents"><dt className="text-[var(--text-muted)]">{label}</dt><dd className="break-words text-right">{fact}</dd></div>)}
      </dl>
      {row.status === 'skipped' && <p className="text-xs text-[var(--text-muted)]">The presence map says this field was left out, so its value comes from the message before it or from the template.</p>}

      {!isHeader && (
        <form onSubmit={apply(() => onValue(value))} className="space-y-1.5">
          <label className="block text-xs font-medium text-[var(--text-muted)]" htmlFor="field-value">Value</label>
          <div className="flex gap-2">
            <input id="field-value" value={value} onChange={(e) => setValue(e.target.value)} className="fx-input min-w-0 flex-1 font-mono" />
            <button type="submit" disabled={value === row.raw} className="fx-btn-primary">Set value</button>
          </div>
        </form>
      )}
      {own.length > 0 && row.status !== 'error' && (
        <form
          onSubmit={apply(() => {
            const next = hexToBytes(text);
            if (next.length !== own.length) throw new Error(`This field takes ${own.length} ${own.length === 1 ? 'byte' : 'bytes'}; you entered ${next.length}.`);
            onBytes(row.offset, next);
          })}
          className="space-y-1.5"
        >
          <label className="block text-xs font-medium text-[var(--text-muted)]" htmlFor="field-bytes">Bytes (hex)</label>
          <div className="flex gap-2">
            <input id="field-bytes" value={text} onChange={(e) => setText(e.target.value)} className="fx-input min-w-0 flex-1 font-mono" />
            <button type="submit" disabled={text === bytesToHex(own, ' ')} className="fx-btn-secondary">Set bytes</button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}

      {own.length > 0 && own.length <= 16 && (
        <div className="space-y-1.5">
          <h3 className="text-xs font-medium text-[var(--text-muted)]">Bits</h3>
          <div className="grid grid-cols-2 gap-1.5 font-mono text-xs">
            {own.map((byte, i) => (
              <span key={i} className="flex justify-between gap-2 rounded-md bg-[var(--card-hover)] px-2 py-1"><span className="text-[var(--text-muted)]">{bytesToHex([byte])}</span>{byte.toString(2).padStart(8, '0').replace(/(.{4})/, '$1 ')}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
