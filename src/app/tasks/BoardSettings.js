'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { deleteColumn, deleteRow, shiftColumn } from '@/lib/kanbanBoard';
import Dialog from '@/components/Dialog';
import Tabs from '@/components/Tabs';

function AddLine({ label, placeholder, onAdd }) {
  const [text, setText] = useState('');
  return (
    <form className="flex gap-2 pt-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onAdd(text.trim()); setText(''); } }}>
      <input aria-label={label} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} className="fx-input min-w-0 flex-1" />
      <button type="submit" disabled={!text.trim()} className="fx-btn-primary"><Plus className="h-4 w-4" aria-hidden="true" /> Add</button>
    </form>
  );
}

export default function BoardSettings({ columns, setColumns, rows, setRows, tasks, setTasks, shadeOf, onClose }) {
  const [tab, setTab] = useState('columns');
  const [error, setError] = useState('');
  const edit = (id, patch) => setColumns((c) => ({ ...c, [id]: { ...c[id], ...patch } }));
  const attempt = (change) => { try { change(); setError(''); } catch (e) { setError(e.message); } };
  const removeColumn = (id) => attempt(() => { const next = deleteColumn({ tasks, columns }, id); setTasks(next.tasks); setColumns(next.columns); });
  const removeRow = (id) => attempt(() => { const next = deleteRow({ tasks, rows }, id); setTasks(next.tasks); setRows(next.rows); });
  const keys = Object.keys(columns);

  return (
    <Dialog title="Board settings" onClose={onClose} footer={<button type="button" onClick={onClose} className="fx-btn-primary">Done</button>}>
      <Tabs label="What to change" options={[{ id: 'columns', label: 'Columns' }, { id: 'rows', label: 'Swimlanes' }]} value={tab} onChange={setTab} />
      {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      {tab === 'columns' ? (
        <div className="space-y-2">
          <p className="text-sm text-[var(--text-muted)]">Deleting a column moves its tasks to the first one left. A limit marks the column when it holds too many tasks.</p>
          {keys.map((id, i) => (
            <div key={id} className="flex items-center gap-2">
              <input type="color" aria-label={`Colour of ${columns[id].label}`} value={/^#[0-9a-f]{6}$/i.test(columns[id].color) ? columns[id].color : '#71717a'} onChange={(e) => edit(id, { color: e.target.value, bg: `${e.target.value}0a`, custom: true })} className="sr-only peer" id={`colour-${id}`} />
              <label htmlFor={`colour-${id}`} title="Pick a colour" className="h-5 w-5 shrink-0 cursor-pointer rounded-full border border-[var(--border)] peer-focus-visible:outline-2" style={{ background: shadeOf(id) }} />
              <input aria-label="Column name" value={columns[id].label} onChange={(e) => edit(id, { label: e.target.value })} onBlur={(e) => !e.target.value.trim() && edit(id, { label: 'Untitled' })} className="fx-input min-w-0 flex-1" />
              <input type="number" min="0" aria-label={`Limit for ${columns[id].label}`} placeholder="Limit" value={columns[id].limit || ''} onChange={(e) => edit(id, { limit: Math.max(0, parseInt(e.target.value, 10) || 0) })} className="fx-input w-20" />
              <button type="button" className="fx-icon-btn" disabled={i === 0} title="Move earlier" aria-label={`Move ${columns[id].label} earlier`} onClick={() => setColumns((c) => shiftColumn(c, id, -1))}><ArrowUp className="h-4 w-4" aria-hidden="true" /></button>
              <button type="button" className="fx-icon-btn" disabled={i === keys.length - 1} title="Move later" aria-label={`Move ${columns[id].label} later`} onClick={() => setColumns((c) => shiftColumn(c, id, 1))}><ArrowDown className="h-4 w-4" aria-hidden="true" /></button>
              <button type="button" className="fx-icon-btn hover:text-bad" title="Delete column" aria-label={`Delete ${columns[id].label}`} onClick={() => removeColumn(id)}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
            </div>
          ))}
          <AddLine label="New column" placeholder="New column, e.g. Review" onAdd={(label) => setColumns((c) => ({ ...c, [`col-${Date.now()}`]: { label, color: '#71717a', bg: '#71717a0a' } }))} />
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-[var(--text-muted)]">Swimlanes split the board into rows, such as one per client. Deleting one moves its tasks to the first one left.</p>
          {rows.map((row) => (
            <div key={row.id} className="flex items-center gap-2">
              <input aria-label="Swimlane name" value={row.label} onChange={(e) => setRows((r) => r.map((x) => (x.id === row.id ? { ...x, label: e.target.value } : x)))} className="fx-input min-w-0 flex-1" />
              <button type="button" className="fx-icon-btn hover:text-bad" title="Delete swimlane" aria-label={`Delete ${row.label}`} onClick={() => removeRow(row.id)}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
            </div>
          ))}
          <AddLine label="New swimlane" placeholder="New swimlane, e.g. Client A" onAdd={(label) => setRows((r) => [...r, { id: `row-${Date.now()}`, label }])} />
        </div>
      )}
    </Dialog>
  );
}
