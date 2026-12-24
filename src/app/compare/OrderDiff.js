import { useMemo, useState, useTransition } from 'react';
import { ChevronDown, ChevronRight, Download, Search, X } from 'lucide-react';
import Overlay from '@/components/Overlay';
import RowPager from '@/components/RowPager';
import { compareMessages, groupByTag } from '@/lib/compareEngine';
import { MODES, compareFixFiles, differencesCsv, messageName, parseFixFile, suggestMode, toWire } from '@/lib/fixFileDiff';
import { tagNameIn, valueMeaningIn } from '@/lib/fixVersions';
import DiffTable from './DiffTable';

const MODE_TEXT = {
  session: { label: 'Same session, both sides', help: 'Messages are paired by sender, target and sequence number. Anything lost or altered is a difference.' },
  behaviour: { label: 'Two runs of the same scenario', help: 'Orders are paired by ID, or by symbol, side, quantity and price when the IDs are new. Logons, heartbeats and other session messages are left out.' },
};
const HOW = { details: 'Paired by symbol, side, quantity and price', guess: 'Best guess: several orders look alike, or its details changed' };
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const timeOf = (m) => m.tags[52]?.split('-')[1] ?? '';

function MessageCell({ message }) {
  if (!message) return <div className="flex items-center rounded-lg border border-dashed border-red-500/40 px-3 py-2 text-[11px] text-red-400">Not in this file</div>;
  return (
    <div className="min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--card)] px-3 py-2">
      <span className="block truncate text-xs font-semibold">{messageName(message)}</span>
      <span className="font-mono text-[10px] text-[var(--text-muted)]">line {message.lineNumber.toLocaleString('en-US')} {timeOf(message)}</span>
    </div>
  );
}

function Item({ item, onOpen }) {
  const { m1, m2, status, fields } = item;
  const version = (m1 ?? m2).version;
  const value = (tag, v) => {
    if (v === null) return 'missing';
    const meaning = valueMeaningIn(tag, v, version);
    return meaning === v ? v : `${v} (${meaning})`;
  };
  return (
    <button type="button" data-status={status} onClick={() => onOpen(item)} title="Show all fields" className={`block w-full cursor-pointer space-y-2 rounded-xl border p-2 text-left hover:border-[var(--primary-border)] ${status === 'same' ? 'border-transparent' : status === 'changed' ? 'border-yellow-500/30 bg-yellow-500/5' : 'border-red-500/20 bg-red-500/5'}`}>
      <span className="grid grid-cols-2 gap-2"><MessageCell message={m1} /><MessageCell message={m2} /></span>
      {fields.length > 0 && (
        <span className="grid gap-1 px-1 font-mono text-[11px]">
          {fields.slice(0, 12).map((f, i) => (
            <span key={i} className="break-all">
              <span className="text-[var(--text-muted)]">{tagNameIn(f.tag, version)} ({f.tag})</span>{' '}
              <span className="text-red-400">{value(f.tag, f.val1)}</span> → <span className="text-emerald-400">{value(f.tag, f.val2)}</span>
            </span>
          ))}
          {fields.length > 12 && <span className="text-[var(--text-muted)]">and {fields.length - 12} more</span>}
        </span>
      )}
    </button>
  );
}

function groupTitle(group) {
  if (group.kind === 'session') return 'Session messages';
  if (group.kind === 'other') return `${valueMeaningIn('35', group.type)} messages`;
  return `Order ${group.id}${group.otherId ? ` ↔ ${group.otherId}` : ''}`;
}

function groupVerdict({ items, different }) {
  if (!different) return 'Same';
  if (items.every((i) => i.status === 'only1')) return 'Only in file 1';
  if (items.every((i) => i.status === 'only2')) return 'Only in file 2';
  const count = (status) => items.filter((i) => i.status === status).length;
  return [[count('changed'), 'altered'], [count('only1'), 'only in file 1'], [count('only2'), 'only in file 2']].filter(([n]) => n).map(([n, t]) => `${n} ${t}`).join(', ');
}

function Group({ group, startOpen, onOpen }) {
  const [open, setOpen] = useState(startOpen);
  const [all, setAll] = useState(group.kind === 'order'); // a timeline needs its context; heartbeats do not
  const Icon = open ? ChevronDown : ChevronRight;
  const side = group.side && valueMeaningIn('54', group.side);
  const shown = all ? group.items : group.items.filter((i) => i.status !== 'same');
  return (
    <article className="rounded-xl border border-[var(--border)] bg-[var(--background)]">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left text-xs">
        <Icon className="h-3.5 w-3.5 text-[var(--text-muted)]" />
        <b className="break-all font-mono">{groupTitle(group)}</b>
        <span className="text-[var(--text-muted)]">{[group.symbol, side, group.qty].filter(Boolean).join(' ')}</span>
        {HOW[group.how] && <span className="badge-warn" title={HOW[group.how]}>{group.how === 'guess' ? 'Best guess' : 'New IDs'}</span>}
        <span className={`ml-auto ${group.different ? 'text-yellow-500' : 'text-[var(--text-muted)]'}`}>{groupVerdict(group)}</span>
      </button>
      {open && (
        <div className="space-y-1 border-t border-[var(--border)] p-3">
          {group.kind !== 'order' && (
            <label className="flex cursor-pointer items-center gap-1.5 px-2 pb-1 text-[11px] text-[var(--text-muted)]">
              <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show identical messages
            </label>
          )}
          <RowPager items={shown} pageSize={100}>{(item, i) => <Item key={i} item={item} onOpen={onOpen} />}</RowPager>
        </div>
      )}
    </article>
  );
}

function FieldsPopup({ item, onClose, onSelectTag }) {
  const pair = compareMessages(toWire(item.m1), toWire(item.m2), { delimiter: '\x01' })[0];
  return (
    <Overlay label="Message fields" onClose={onClose} className="flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[85vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)]">
        <div className="flex items-center border-b border-[var(--border)] px-6 py-4 text-sm font-bold">
          {messageName(item.m1 ?? item.m2)}
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto cursor-pointer text-[var(--text-muted)]"><X className="h-4 w-4" /></button>
        </div>
        <div className="overflow-y-auto p-6"><DiffTable rows={groupByTag(pair.tagDiff.full)} pair={pair} onSelectTag={onSelectTag} wrap /></div>
      </div>
    </Overlay>
  );
}

const FILTERS = [
  { id: 'different', label: 'Differences', test: (g) => g.different > 0 },
  { id: 'changed', label: 'Altered', test: (g) => g.items.some((i) => i.status === 'changed') },
  { id: 'only1', label: 'Missing from file 2', test: (g) => g.items.some((i) => i.status === 'only1') },
  { id: 'only2', label: 'Missing from file 1', test: (g) => g.items.some((i) => i.status === 'only2') },
  { id: 'all', label: 'All', test: () => true },
];

export default function OrderDiff({ files, onSelectTag }) {
  const parsed = useMemo(() => [parseFixFile(files.text1), parseFixFile(files.text2)], [files]);
  const suggested = useMemo(() => suggestMode(...parsed), [parsed]);
  const [chosenMode, setChosenMode] = useState(null);
  const [ignoreText, setIgnoreText] = useState(null); // null: the mode's own list
  const [filter, setFilter] = useState('different');
  const [search, setSearch] = useState('');
  const [opened, setOpened] = useState(null);
  const [busy, startTransition] = useTransition();

  const mode = chosenMode ?? suggested;
  const [ignore, setIgnore] = useState(null);
  const { groups, totals } = useMemo(() => compareFixFiles(...parsed, mode, ignore ?? undefined), [parsed, mode, ignore]);

  const q = search.trim().toLowerCase();
  const found = useMemo(
    () => (q ? groups.filter((g) => [g.id, g.otherId, g.symbol, groupTitle(g)].some((v) => v?.toLowerCase().includes(q)) || g.items.some((i) => i.fields.some((f) => f.tag === q || tagNameIn(f.tag).toLowerCase().includes(q)))) : groups),
    [groups, q]
  );
  const shown = found.filter(FILTERS.find((f) => f.id === filter).test);
  const orders = groups.filter((g) => g.kind === 'order');
  const differentOrders = orders.filter((g) => g.different).length;
  const problems = [[totals.only1, `missing from ${files.name2}`], [totals.only2, `missing from ${files.name1}`], [totals.changed, 'altered']].filter(([n]) => n);
  const otherLines = parsed[0].otherLines + parsed[1].otherLines;

  const applyIgnore = (text) => {
    setIgnoreText(text);
    startTransition(() => setIgnore(text.split(/\D+/).filter(Boolean)));
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob(['\uFEFF', differencesCsv(shown)], { type: 'text/csv;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: 'fix-differences.csv' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className={`space-y-4 ${busy ? 'opacity-60' : ''}`}>
      <div>
        <h2 className="text-sm font-bold">
          {problems.length === 0 ? 'No differences' : problems.map(([n, text]) => `${plural(n, 'message')} ${text}`).join(', ')}
        </h2>
        <p className="text-[11px] text-[var(--text-muted)]">
          {plural(orders.length, 'order')}: {differentOrders.toLocaleString('en-US')} with differences, {(orders.length - differentOrders).toLocaleString('en-US')} the same.
          {otherLines > 0 && ` ${plural(otherLines, 'line')} without a FIX message ${otherLines === 1 ? 'was' : 'were'} skipped; see the Text view.`}
        </p>
      </div>

      <div className="grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 md:grid-cols-2">
        <label className="fx-section-label space-y-1.5">
          <span className="block">These files are</span>
          <select value={mode} onChange={(e) => { const next = e.target.value; startTransition(() => { setChosenMode(next); setIgnore(null); setIgnoreText(null); }); }} className="fx-input w-full">
            {Object.entries(MODE_TEXT).map(([id, m]) => <option key={id} value={id}>{m.label}{id === suggested ? ' (suggested)' : ''}</option>)}
          </select>
        </label>
        <label className="fx-section-label space-y-1.5">
          <span className="block">Ignore tags</span>
          <input type="text" value={ignoreText ?? MODES[mode].ignore.join(', ')} onChange={(e) => applyIgnore(e.target.value)} className="fx-input w-full font-mono" />
        </label>
        <p className="text-[11px] text-[var(--text-muted)] md:col-span-2">{MODE_TEXT[mode].help}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)} className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${filter === f.id ? 'border-[var(--primary-border)] bg-[var(--primary-faint)] text-[var(--primary)]' : 'border-[var(--border)] text-[var(--text-muted)]'}`}>
            {f.label} <span className="font-mono">{found.filter(f.test).length.toLocaleString('en-US')}</span>
          </button>
        ))}
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Order, symbol or changed field" aria-label="Search orders" className="fx-input w-full !pl-8" />
        </div>
        <button type="button" onClick={download} disabled={!shown.some((g) => g.different)} className="fx-btn-secondary px-3 py-1.5 text-[11px]"><Download className="h-3.5 w-3.5" /> CSV</button>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--border)] p-8 text-center text-xs text-[var(--text-muted)]">
          {problems.length === 0 && !q ? 'Every message is the same, apart from the ignored tags.' : 'Nothing matches these filters.'}
        </p>
      ) : (
        <div className="space-y-2">
          <RowPager key={`${filter}-${q}`} items={shown} pageSize={50}>
            {(group) => <Group key={`${mode}-${group.key}`} group={group} startOpen={shown.length === 1} onOpen={setOpened} />}
          </RowPager>
        </div>
      )}
      {opened && <FieldsPopup item={opened} onClose={() => setOpened(null)} onSelectTag={onSelectTag} />}
    </div>
  );
}
