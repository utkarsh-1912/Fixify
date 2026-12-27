'use client';

import { useState } from 'react';
import { CircleAlert, CircleCheck } from 'lucide-react';
import Facts from '@/components/Facts';
import SearchBox from '@/components/SearchBox';
import SohVisualizer from '@/components/SohVisualizer';
import Tabs from '@/components/Tabs';
import { PaneSection } from '@/components/Workspace';
import { OrderTimeline, SequenceFlow } from './OrderFlow';

const VIEWS = [{ id: 'details', label: 'Details' }, { id: 'lifecycle', label: 'Timeline' }, { id: 'sequence', label: 'Sequence flow' }];
const LINKED = ['37', '70', '72', '23', '26']; // besides ClOrdID, the IDs that connect a message to others
const KEY_TAGS = new Set(['8', '9', '35', '11', '10', '52', '90052']);
const IDS = [['70', 'AllocID (70)'], ['72', 'RefAllocID (72)'], ['23', 'IOIid (23)'], ['26', 'IOIRefID (26)'], ['37', 'OrderID (37)'], ['117', 'QuoteID (117)'], ['17', 'ExecID (17)']];

const sentAt = (line) => {
  const time = line.timestampObj instanceof Date ? line.timestampObj : new Date(line.timestampObj);
  return Number.isNaN(time.getTime()) || time.getTime() === 0 ? 'Unknown' : time.toISOString().replace('T', ' ');
};

function Fields({ fields, onTag }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = q ? fields.filter((f) => [f.tag, f.name, f.val, f.meaning].some((v) => String(v ?? '').toLowerCase().includes(q))) : fields;
  return (
    <PaneSection title={`Fields (${q ? `${shown.length} of ${fields.length}` : fields.length})`} actions={<SearchBox label="Find a field" placeholder="Tag, name or value" value={query} onChange={setQuery} className="w-44" />}>
      <div className="-mx-2.5 overflow-x-auto">
        <table className="fx-table fx-table-compact">
          <thead><tr><th>Tag</th><th>Field</th><th>Value</th></tr></thead>
          <tbody>
            {shown.map((f, i) => (
              <tr key={i} onClick={() => onTag(f.tag)} className="cursor-pointer">
                <td><button type="button" title={`What is tag ${f.tag}?`} className={`cursor-pointer ${KEY_TAGS.has(f.tag) ? 'font-semibold text-[var(--primary)]' : ''}`}>{f.tag}</button></td>
                <td>{f.name}</td>
                <td className="break-all text-[var(--foreground)]">{f.val}{f.meaning !== f.val && <span className="block text-[var(--text-muted)]">{f.meaning}</span>}</td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={3} className="py-4 text-center text-[var(--text-muted)]">No field matches.</td></tr>}
          </tbody>
        </table>
      </div>
    </PaneSection>
  );
}

/** The message chosen in Logs Processor: its checks and fields, its order over time, and the message flow. */
export default function MessagePanel({ line, file, fields, delimiter, flow, view, onView, onTag, onPick, onChain, onExpand }) {
  const tags = line.validation?.tags || {};
  const errors = line.validation?.errors || [];
  const linked = line.clOrdID || LINKED.some((tag) => tags[tag]);
  const others = IDS.filter(([tag]) => tags[tag]).map(([tag, label]) => [label, tags[tag]]);
  const ids = line.clOrdID ? [['ClOrdID (11)', line.clOrdID]] : others.length ? others : [['ClOrdID (11)', 'None']];
  return (
    <>
      <section aria-label="Message" className="space-y-2">
        <p className="text-base font-semibold leading-snug">{line.validation?.msgTypeName || line.msgType || 'Unknown type'}</p>
        {linked && <Tabs label="Show" options={VIEWS} value={view} onChange={onView} />}
      </section>
      {view === 'details' || !linked ? (
        <>
          <section aria-label="Checks" className="space-y-2">
            {errors.length ? (
              <div className="text-sm text-bad">
                <p className="flex items-center gap-2 font-medium"><CircleAlert className="h-4 w-4 shrink-0" aria-hidden="true" /> This message has errors</p>
                <ul className="mt-1 space-y-0.5 pl-6 text-xs">{errors.map((e, i) => <li key={i} className="break-words">{e}</li>)}</ul>
              </div>
            ) : <p className="flex items-center gap-2 text-sm"><CircleCheck className="h-4 w-4 shrink-0 text-ok" aria-hidden="true" /> Checksum and length are correct</p>}
            <Facts rows={[['Sequence', line.validation?.msgSeqNum || 'Unknown'], ['Sent at', sentAt(line)], ['File', file], ...ids]} />
          </section>
          <Fields key={line.id} fields={fields} onTag={onTag} />
        </>
      ) : (
        <section aria-label={view === 'lifecycle' ? 'Timeline' : 'Sequence flow'}>
          {view === 'lifecycle'
            ? <OrderTimeline flow={flow} selected={line} onSelect={(m) => onPick(m, 'timeline')} onChain={onChain} />
            : <SequenceFlow flow={flow} selected={line} onSelect={(m) => onPick(m, 'sequence')} onChain={onChain} onExpand={onExpand} />}
        </section>
      )}
      <PaneSection title="Raw message" collapsible>
        <div className="max-h-40 overflow-y-auto break-all font-mono text-xs leading-relaxed text-[var(--text-muted)]"><SohVisualizer content={line.content} delimiter={delimiter} /></div>
      </PaneSection>
    </>
  );
}
