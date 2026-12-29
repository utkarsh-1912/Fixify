'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { BookOpen, Check, Copy, Search, Plus } from 'lucide-react';
import Chips from '@/components/Chips';
import { Field } from '@/components/Option';
import Pager from '@/components/Pager';
import Panel from '@/components/Panel';
import TagDetailsModal from '@/components/TagDetailsModal';
import Workspace, { PaneSection } from '@/components/Workspace';
import { copyText } from '@/lib/copyText';
import { getCustomDialect } from '@/lib/dialect';
import { useStoredState } from '@/lib/useStoredState';
import fix40 from '@/data/FIX/FIX40.json';
import fix41 from "@/data/FIX/FIX41.json";
import fix42 from '@/data/FIX/FIX42.json';
import fix43 from "@/data/FIX/FIX43.json";
import fix44 from '@/data/FIX/FIX44.json';
import fix50 from '@/data/FIX/FIX50.json';
import fixt11 from '@/data/FIX/FIXT11.json';

const DICT_VERSIONS = [
  { value: "FIX.4.0", label: "FIX 4.0", data: fix40 },
  { value: "FIX.4.1", label: "FIX 4.1", data: fix41 },
  { value: "FIX.4.2", label: "FIX 4.2", data: fix42 },
  { value: "FIX.4.3", label: "FIX 4.3", data: fix43 },
  { value: "FIX.4.4", label: "FIX 4.4", data: fix44 },
  { value: "FIX.5.0", label: "FIX 5.0", data: fix50 },
  { value: "FIXT.1.1", label: "FIXT 1.1", data: fixt11 },
];

// Tag numbers shown for each quick-filter category (static, so defined once outside the component).
const CATEGORY_TAG_MAP = {
  header: [8, 9, 10, 34, 49, 56, 52, 115, 128, 50, 57],
  session: [35, 98, 108, 141, 7, 16, 123, 36, 112, 2],
  orders: [11, 41, 55, 54, 38, 40, 44, 99, 59, 21, 15, 207],
  exec: [37, 17, 150, 39, 151, 14, 6, 103, 373, 198, 19],
  parties: [453, 448, 447, 452, 802, 803],
};
const CATEGORIES = [['all', 'All'], ['header', 'Header and trailer'], ['session', 'Session'], ['orders', 'Orders'], ['exec', 'Executions'], ['parties', 'Parties'], ['custom', 'Custom (5000 and up)']];

const plain = (text) => String(text ?? '').toLowerCase().replace(/_/g, ' ');
const words = (text) => String(text ?? '').replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());
const inCategory = (field, category) => category === 'all' || (category === 'custom' ? Number(field.tag) >= 5000 || field.isCustom : CATEGORY_TAG_MAP[category].includes(Number(field.tag)));
const matches = (field, query) => [field.tag, field.name, field.type, ...(field.values || []).flatMap((v) => [v.enum, v.description])].some((v) => plain(v).includes(query));

export default function DictionaryPage() {
  const [version, setVersion] = useStoredState('fixify-dict-version', 'FIX.4.4');
  const [query, setQuery] = useStoredState('fixify-dict-query', '');
  const [category, setCategory] = useStoredState('fixify-dict-category', 'all');
  const [dialect, setDialect] = useState(null);
  const [openTag, setOpenTag] = useState(null);
  const [copied, setCopied] = useState(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(60);
  const input = useRef(null);

  useEffect(() => {
    const custom = getCustomDialect() || null;
    setDialect(custom);
    if (custom && !localStorage.getItem('fixify-dict-version')) setVersion(custom.version);
    // Ctrl+F searches the dictionary, not only the rows on screen.
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'f') return;
      e.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setVersion]);

  const versions = useMemo(() => (dialect ? [...DICT_VERSIONS, { value: dialect.version, label: `Your dictionary (${dialect.version})`, data: dialect }] : DICT_VERSIONS), [dialect]);
  const current = versions.find((v) => v.value === version) || DICT_VERSIONS[4];
  const found = useMemo(() => {
    const q = plain(query).trim();
    return (current.data.fields || []).filter((f) => !q || matches(f, q));
  }, [current, query]);
  const shown = useMemo(() => found.filter((f) => inCategory(f, category)), [found, category]);
  const perPage = pageSize === 'all' ? Math.max(1, shown.length) : pageSize;
  const pageCount = Math.max(1, Math.ceil(shown.length / perPage));
  const now = Math.min(page, pageCount);

  const copy = async (event, tag) => {
    event.stopPropagation();
    if (!(await copyText(String(tag)))) return;
    setCopied(tag);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <Workspace
      id="dictionary" icon={BookOpen} title="FIX Dictionary" description="Look up any FIX field: its name, type and allowed values, in every version from 4.0 to 5.0."
      actions={<Link href="/custom-dialect" title="Add your own dictionary" className="fx-btn-secondary fx-keep-text"><Plus className="h-4 w-4" aria-hidden="true" /> Custom</Link>}
      left={<>
        <PaneSection title="Search">
          <label className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
            <input ref={input} type="search" aria-label="Find a field" placeholder="Tag, name, type or value" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} onKeyDown={(e) => { if (e.key === 'Escape') { setQuery(''); e.currentTarget.blur(); } }} className="fx-input w-full !pl-9" /></label>
          <Field label="FIX version">
            <select value={current.value} onChange={(e) => { setVersion(e.target.value); setPage(1); }} className="fx-input w-full">{versions.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}</select>
          </Field>
        </PaneSection>
        <PaneSection collapsible title="Kind of field"><Chips label="Kind of field" value={category} onChange={(c) => { setCategory(c); setPage(1); }} options={CATEGORIES.map(([id, label]) => ({ id, label, count: found.filter((f) => inCategory(f, id)).length }))} /></PaneSection>
      </>}
      leftTitle="Search" leftWidth={300}
      right={openTag && <TagDetailsModal docked isOpen tag={openTag} version={current.value} onClose={() => setOpenTag(null)} onTagSelect={setOpenTag} />} rightTitle={`Tag ${openTag}`} onCloseRight={() => setOpenTag(null)}
    >
      <Panel flush title={`${current.label} fields (${shown.length.toLocaleString('en-US')})`}>
        <div className="overflow-x-auto"><table className="fx-table">
          <thead><tr><th>Tag</th><th>Name</th><th>Type</th><th>Values</th><th><span className="sr-only">Copy</span></th></tr></thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={5} className="!py-8 text-center text-[var(--text-muted)]">No field matches. <button type="button" onClick={() => { setQuery(''); setCategory('all'); }} className="cursor-pointer font-medium text-[var(--foreground)] underline">Show all fields</button></td></tr>}
            {shown.slice((now - 1) * perPage, now * perPage).map((f) => (
              <tr key={f.tag} onClick={() => setOpenTag(f.tag)} aria-selected={openTag === f.tag} className={`cursor-pointer ${openTag === f.tag ? 'bg-[var(--primary-faint)]' : 'hover:bg-[var(--card-hover)]'}`}>
                <td className="font-semibold tabular-nums">{f.tag}</td>
                <td><button type="button" className="cursor-pointer text-left font-medium hover:underline">{f.name}</button></td>
                <td className="text-[var(--text-muted)]">{f.type || 'STRING'}</td>
                <td className="text-[var(--text-muted)]">{(f.values || []).slice(0, 3).map((v) => `${v.enum} ${words(v.description)}`).join(', ')}{f.values?.length > 3 && <>, <span title={f.values.slice(3, 40).map((v) => `${v.enum} ${words(v.description)}`).join('\n')} className="underline decoration-dotted">and {f.values.length - 3} more</span></>}</td>
                <td className="text-right"><button type="button" title={copied === f.tag ? 'Copied' : 'Copy the tag number'} aria-label={`Copy tag ${f.tag}`} onClick={(e) => copy(e, f.tag)} className="fx-icon-btn">{copied === f.tag ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</button></td>
              </tr>
            ))}
          </tbody>
        </table></div>
        {shown.length > 0 && <div className="px-2.5 pb-2.5"><Pager page={now} pageCount={pageCount} total={shown.length} noun="fields" pageSize={pageSize} sizes={[30, 60, 100, 200]} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} /></div>}
      </Panel>
    </Workspace>
  );
}
