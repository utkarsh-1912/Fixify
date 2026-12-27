'use client';

import { useState } from 'react';
import { Link2, Unlink } from 'lucide-react';
import Dialog from '@/components/Dialog';
import RowPager from '@/components/RowPager';
import SearchBox from '@/components/SearchBox';
import { nameOf } from './OrderTrace';

const REASONS = [['clOrdID', 'Client order ID'], ['orderID', 'Broker order ID'], ['execID', 'Execution ID']];

function Picker({ label, messages, other, taken, value, onChange }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = messages.filter((m) => m.id !== other?.id && !taken.has(m.id) && (!q || [m.clOrdID, m.orderID, m.execID, m.msgTypeName, m.sender, m.target].some((v) => v.toLowerCase().includes(q))));
  return (
    <section aria-label={label} className="min-w-0 space-y-2">
      <h3 className="text-xs font-semibold">{label}</h3>
      <SearchBox label={`Find the ${label.toLowerCase()}`} placeholder="ID, type or firm" value={query} onChange={setQuery} className="w-full" />
      <div className="h-56 overflow-y-auto rounded-xl border border-[var(--border)] p-1">
        {shown.length === 0 && <p className="py-4 text-center text-xs text-[var(--text-muted)]">No messages</p>}
        <RowPager key={q} items={shown} pageSize={200}>{(m) => (
          <button key={m.id} type="button" aria-pressed={value?.id === m.id} onClick={() => onChange(m)} className={`block w-full cursor-pointer rounded-lg px-2.5 py-1.5 text-left ${value?.id === m.id ? 'bg-[var(--primary)] text-[var(--background)]' : 'hover:bg-[var(--card-hover)]'}`}>
            <span className="block truncate text-sm font-medium">{m.clOrdID || m.orderID || m.execID || m.msgTypeName}</span>
            <span className="block truncate text-xs opacity-75">{m.msgTypeName}, {m.sender} to {m.target}</span>
          </button>
        )}</RowPager>
      </div>
    </section>
  );
}

/** Join two messages that share no ID, and undo such links. */
export default function LinkDialog({ messages, links, onChange, onClose }) {
  const [a, setA] = useState(null);
  const [b, setB] = useState(null);
  const [field, setField] = useState('clOrdID');
  const taken = new Set(links.flatMap((l) => [l.idA, l.idB]));
  const add = () => {
    onChange([...links, { idA: a.id, idB: b.id, field }]);
    setA(null);
    setB(null);
  };
  return (
    <Dialog
      title="Link by hand" subtitle="Pick two messages that belong to the same order but share no ID." icon={Link2} size="wide" onClose={onClose}
      footer={<button type="button" onClick={add} disabled={!a || !b} className="fx-btn-primary"><Link2 className="h-4 w-4" aria-hidden="true" /> Link these messages</button>}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Picker label="First message" messages={messages} other={b} taken={taken} value={a} onChange={setA} />
        <Picker label="Second message" messages={messages} other={a} taken={taken} value={b} onChange={setB} />
      </div>
      <label className="flex flex-wrap items-center gap-2 text-sm">They belong together by
        <select value={field} onChange={(e) => setField(e.target.value)} className="fx-input">{REASONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
      </label>
      {links.length > 0 && (
        <section aria-label="Links made by hand" className="space-y-1.5">
          <h3 className="text-xs font-semibold">Links made by hand</h3>
          {links.map((l, i) => (
            <div key={`${l.idA} ${l.idB}`} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] px-2.5 py-1.5 text-sm">
              <span className="min-w-0 break-words">{nameOf(messages.find((m) => m.id === l.idA))} and {nameOf(messages.find((m) => m.id === l.idB))}<span className="block text-xs text-[var(--text-muted)]">{REASONS.find(([id]) => id === l.field)?.[1]}</span></span>
              <button type="button" title="Remove this link" aria-label="Remove this link" onClick={() => onChange(links.filter((_, n) => n !== i))} className="fx-icon-btn shrink-0"><Unlink aria-hidden="true" /></button>
            </div>
          ))}
        </section>
      )}
    </Dialog>
  );
}
