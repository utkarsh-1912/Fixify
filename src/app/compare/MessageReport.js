import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle, ChevronDown, ChevronRight, Eye, Layers, Search, X } from 'lucide-react';
import Overlay from '@/components/Overlay';
import Pager from '@/components/Pager';
import RowPager from '@/components/RowPager';
import SohVisualizer from '@/components/SohVisualizer';
import { ADMIN_TAGS, groupByTag, isIdentical } from '@/lib/compareEngine';
import DiffTable from './DiffTable';

function MessageStatus({ label, valid, count, errors, raw, delimiter }) {
  const [open, setOpen] = useState(false);
  const Icon = valid ? CheckCircle : AlertCircle;
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div className={`space-y-2 rounded-xl border p-3.5 text-xs ${valid ? 'border-[var(--primary-border)] bg-[var(--primary-faint)]' : 'border-red-500/20 bg-red-500/5'}`}>
      <p className={`flex items-center gap-2 font-semibold ${valid ? 'text-[var(--primary)]' : 'text-red-400'}`}>
        <Icon className="h-4 w-4" /> {label}: {valid ? 'valid message' : 'validation error'}
        <span className="ml-auto font-mono text-[10px] text-[var(--text-muted)]">{count} tags</span>
      </p>
      {!valid && errors.length > 0 && <ul className="list-disc pl-6 text-[11px] text-red-400">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
      {raw && (
        <>
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex cursor-pointer items-center gap-1.5 text-[10px] font-bold text-[var(--text-muted)]">
            <Chevron className="h-3 w-3" /> Raw message
          </button>
          {open && <div className="max-h-24 select-all overflow-y-auto rounded bg-[var(--background)] p-2.5"><SohVisualizer content={raw} delimiter={delimiter} /></div>}
        </>
      )}
    </div>
  );
}

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'different', label: 'Different' },
  { id: 'mismatch', label: 'Values differ' },
  { id: 'missingIn1', label: 'Missing in 1' },
  { id: 'missingIn2', label: 'Missing in 2' },
];
const passes = (row, filter) => filter === 'all' || (filter === 'different' ? row.status !== 'match' : row.status === filter);

/** The result of comparing messages: which pair, whether each side is valid, and the fields. */
export default function MessageReport({ pairs, index, onIndex, delimiter, onSelectTag }) {
  const [filter, setFilter] = useState('all');
  const [hideAdmin, setHideAdmin] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [showAll, setShowAll] = useState(false);
  const pair = pairs[index];

  const rows = useMemo(() => groupByTag(pair.tagDiff.full).filter((r) => !hideAdmin || !ADMIN_TAGS.has(r.tag)), [pair, hideAdmin]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(
      (r) => passes(r, filter) && (!q || [r.tag, r.tagName, ...r.values1, ...r.values2, ...r.mappedValues1, ...r.mappedValues2].some((v) => String(v).toLowerCase().includes(q)))
    );
  }, [rows, filter, search]);

  const size = pageSize === 'all' ? Math.max(1, shown.length) : pageSize;
  const pageCount = Math.max(1, Math.ceil(shown.length / size));
  const current = Math.min(page, pageCount);

  return (
    <div className={pairs.length > 1 ? 'grid gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]' : ''}>
      {pairs.length > 1 && (
        <nav aria-label="Message pairs" className="fx-custom-scroll max-h-[40rem] space-y-1.5 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--card)] p-2">
          <RowPager items={pairs} pageSize={200} focusIndex={index}>
            {(p, i) => (
              <button
                key={i}
                type="button"
                aria-current={i === index ? 'true' : undefined}
                onClick={() => { onIndex(i); setPage(1); }}
                className={`w-full cursor-pointer rounded-lg border px-3 py-2 text-left font-mono text-[11px] ${i === index ? 'border-[var(--primary-border)] bg-[var(--primary-faint)]' : 'border-transparent hover:bg-[var(--card-hover)]'}`}
              >
                <span className="flex items-center gap-2 font-bold">
                  Pair #{i + 1}
                  <span className={`ml-auto text-[10px] ${isIdentical(p) ? 'text-[var(--text-muted)]' : 'text-red-400'}`}>{isIdentical(p) ? 'Identical' : 'Different'}</span>
                </span>
                <span className="block truncate text-[10px] text-[var(--text-muted)]">{p.msgType1} ({p.tagCount1}) → {p.msgType2} ({p.tagCount2})</span>
              </button>
            )}
          </RowPager>
        </nav>
      )}

      <section aria-label="Comparison result" className="min-w-0 space-y-5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-5">
        <h2 className="flex flex-wrap items-center gap-2 text-sm font-bold">
          {pairs.length > 1 && `Pair #${index + 1}: `}{pair.msgType1} vs {pair.msgType2}
          <span className={isIdentical(pair) ? 'badge-success' : 'badge-warn'}>{isIdentical(pair) ? 'Identical' : 'Different'}</span>
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <MessageStatus key={`1-${index}`} label="Message 1" valid={pair.isValid1} count={pair.tagCount1} errors={pair.errors1} raw={pair.line1} delimiter={delimiter} />
          <MessageStatus key={`2-${index}`} label="Message 2" valid={pair.isValid2} count={pair.tagCount2} errors={pair.errors2} raw={pair.line2} delimiter={delimiter} />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => { setFilter(f.id); setPage(1); }}
                className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${filter === f.id ? 'border-[var(--primary-border)] bg-[var(--primary-faint)] text-[var(--primary)]' : 'border-[var(--border)] text-[var(--text-muted)]'}`}
              >
                {f.label} <span className="font-mono">{rows.filter((r) => passes(r, f.id)).length}</span>
              </button>
            ))}
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <input type="checkbox" checked={hideAdmin} onChange={(e) => { setHideAdmin(e.target.checked); setPage(1); }} /> Hide admin tags
          </label>
          <div className="relative ml-auto w-full sm:w-60">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input type="text" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search tag, name or value" aria-label="Search fields" className="fx-input w-full !pl-8" />
          </div>
          <button type="button" onClick={() => setShowAll(true)} disabled={shown.length === 0} className="fx-btn-secondary px-3 py-1.5 text-[11px]"><Eye className="h-3.5 w-3.5" /> View all</button>
        </div>

        {shown.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--border)] p-8 text-center text-xs text-[var(--text-muted)]">
            {isIdentical(pair) && filter !== 'all' && !search ? 'These messages have no differences.' : 'No fields match these filters.'}
          </p>
        ) : (
          <>
            <DiffTable rows={shown.slice((current - 1) * size, current * size)} pair={pair} onSelectTag={onSelectTag} />
            <Pager page={current} pageCount={pageCount} total={shown.length} noun="tags" pageSize={pageSize} onPage={setPage} onPageSize={(s) => { setPageSize(s); setPage(1); }} />
          </>
        )}
      </section>

      {showAll && (
        <Overlay label="Full tag comparison" onClose={() => setShowAll(false)} className="flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="flex max-h-[85vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)]">
            <div className="flex items-center gap-2 border-b border-[var(--border)] px-6 py-4 text-sm font-bold">
              <Layers className="h-4 w-4 text-[var(--primary)]" /> Full tag comparison ({shown.length} tags)
              <button type="button" onClick={() => setShowAll(false)} aria-label="Close" className="ml-auto cursor-pointer text-[var(--text-muted)]"><X className="h-4 w-4" /></button>
            </div>
            <div className="overflow-y-auto p-6"><DiffTable rows={shown} pair={pair} onSelectTag={onSelectTag} wrap /></div>
          </div>
        </Overlay>
      )}
    </div>
  );
}
