'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, ChevronDown, ChevronsDownUp, ChevronsUpDown, ChevronUp, CodeXml, Copy, Download, Minimize2, RotateCcw, Search, X, XCircle } from 'lucide-react';
import DropArea from '@/components/DropArea';
import Option from '@/components/Option';
import Panel from '@/components/Panel';
import SampleButton from '@/components/SampleButton';
import SourceBox from '@/components/SourceBox';
import Tabs from '@/components/Tabs';
import Workspace, { EmptyState, PaneSection } from '@/components/Workspace';
import { copyText } from '@/lib/copyText';
import { readTextFile } from '@/lib/readTextFile';
import { useStoredState } from '@/lib/useStoredState';
import { checkXml, cleanXml, formatLoose, formatStrict, minifyXml } from '@/lib/xmlTools';
import { elementLines, foldable } from '@/lib/xmlView';
import { formatBytes } from '@/lib/fixdrop/format';
import { PLAIN_TEXT } from '@/lib/plainText';
import XmlLines from './XmlLines';

const LINES = 2000; // drawn at once
const SAMPLE = '<fix major="4" minor="4"><fields><field number="5001" name="DeskCode" type="STRING"/><field number="5002" name="AlgoFamily" type="CHAR"><value enum="V" description="VWAP"/><value enum="T" description="TWAP"/></field><field number="5002" name="Trader &amp; Desk"/></fields></fix>';
const INDENTS = { 2: '  ', 4: '    ', tab: '\t' };
const some = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

/** A setting on one line: its name, and the switch for it. */
const Row = ({ label, children }) => <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span aria-hidden="true" className="font-medium">{label}</span>{children}</div>;

export default function XmlPage() {
  const [input, setInput] = useStoredState('fixify-xml-input', '');
  const [result, setResult] = useStoredState('fixify-xml-formatted', '');
  const [style, setStyle] = useStoredState('fixify-xml-mode', 'regex'); // 'dom' stops at mistakes, 'regex' does not
  const [indent, setIndent] = useStoredState('fixify-xml-indent', '2');
  const [wrap, setWrap] = useStoredState('fixify-xml-wrap', 'no'); // each attribute on its own line
  const [mode, setMode] = useState('paste');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const [limit, setLimit] = useState(LINES);
  const [folded, setFolded] = useState(new Set());
  const [target, setTarget] = useState(null); // the line a problem was opened on
  const [copied, setCopied] = useState(false);
  const search = useRef(null);
  const view = useRef(null);

  const run = (kind, text = input, change = {}) => {
    if (!text.trim()) return;
    const layout = { indent: INDENTS[change.indent ?? indent] ?? '  ', wrap: (change.wrap ?? wrap) === 'yes' };
    setFolded(new Set());
    setTarget(null);
    setLimit(LINES);
    setAt(0);
    setError('');
    try { setResult(kind === 'minify' ? minifyXml(text) : style === 'dom' ? formatStrict(text, layout) : formatLoose(text, layout)); } catch (e) { setResult(''); setError(e.message); }
  };
  const open = (text) => { setInput(text); setMode('paste'); setQuery(''); run('format', text); };
  // A formatted result follows the layout at once; a minified one has none.
  const relayout = (change) => { if (result.includes('\n')) run('format', input, change); };
  const clear = () => { setInput(''); setResult(''); setError(''); setQuery(''); };

  const lines = useMemo(() => (result ? result.split('\n') : []), [result]);
  const check = useMemo(() => (result ? checkXml(result) : null), [result]);
  const replaced = useMemo(() => (result ? cleanXml(input) : null), [result, input]);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return lines.flatMap((text, line) => {
      const low = text.toLowerCase();
      const out = [];
      for (let i = low.indexOf(q); i >= 0; i = low.indexOf(q, i + q.length)) out.push({ line, at: i, end: i + q.length });
      return out;
    });
  }, [lines, query]);
  const byLine = useMemo(() => Map.groupBy ? Map.groupBy(matches, (m) => m.line) : matches.reduce((map, m) => map.set(m.line, [...(map.get(m.line) || []), m]), new Map()), [matches]);
  const active = matches[at % Math.max(1, matches.length)];
  const move = (by) => matches.length && setAt((n) => (n + by + matches.length) % matches.length);

  const ends = useMemo(() => foldable(lines), [lines]);
  const problems = useMemo(() => {
    if (!check) return [];
    const starts = check.places.size ? elementLines(lines) : new Map();
    const lineOf = (text) => {
      const place = check.places.get(text);
      const said = check.kind === 'broken' && /line(?: number)? (\d+)/i.exec(text);
      return place ? starts.get(place.name)?.[place.before] : said ? Math.min(lines.length, Number(said[1])) - 1 : undefined;
    };
    return [...check.errors.map((text) => ({ text, bad: true, line: lineOf(text) })), ...check.warnings.map((text) => ({ text, bad: false, line: lineOf(text) }))];
  }, [check, lines]);
  const badLines = useMemo(() => new Set(problems.map((p) => p.line).filter((n) => n !== undefined)), [problems]);

  // A line that is looked for is never hidden: not by a fold, nor by what is not drawn yet.
  const wanted = [active?.line, target].filter((n) => n != null);
  const closed = new Set([...folded].filter((i) => !wanted.some((n) => n > i && n <= ends.get(i))));
  const shown = Math.max(limit, ...wanted.map((n) => n + 50));
  const rows = [];
  let next = 0;
  while (next < lines.length && rows.length < shown) { rows.push(next); next = closed.has(next) ? ends.get(next) + 1 : next + 1; }
  const fold = (i) => { setTarget(null); setFolded(() => { const now = new Set(closed); if (!now.delete(i)) now.add(i); return now; }); };
  const outline = () => new Set([...ends.keys()].filter((i) => /^\s/.test(lines[i]))); // everything inside the first element

  useEffect(() => { if (active) view.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'center' }); }, [active]);
  useEffect(() => { if (target !== null) view.current?.querySelector(`[data-line="${target + 1}"]`)?.scrollIntoView({ block: 'center' }); }, [target]);

  const size = useMemo(() => new Blob([result]).size, [result]);
  const save = () => {
    const url = URL.createObjectURL(new Blob([result], { type: 'application/xml' }));
    Object.assign(document.createElement('a'), { href: url, download: 'formatted.xml' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const copy = async () => { if (await copyText(result)) { setCopied(true); setTimeout(() => setCopied(false), 1500); } };

  const keys = useRef(null);
  keys.current = (e) => {
    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    let used = true;
    if (ctrl && key === 'enter') run('format');
    else if (ctrl && (e.shiftKey || e.altKey) && key === 'm') run('minify');
    else if (ctrl && key === 'f' && result) { search.current?.focus(); search.current?.select(); }
    else if (ctrl && key === 's' && result) save();
    else if (matches.length && (key === 'f3' || (ctrl && key === 'g'))) move(e.shiftKey ? -1 : 1);
    else used = false;
    if (used) e.preventDefault();
  };
  useEffect(() => {
    const onKey = (e) => keys.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <Workspace
      id="xml" icon={CodeXml} title="XML Formatter" description="Make XML readable and find mistakes in it, with extra checks for FIX dictionaries and strategy files."
      actions={(input || result) && <button type="button" title="Reset" aria-label="Reset" onClick={clear} className="fx-icon-btn"><RotateCcw aria-hidden="true" /></button>}
      left={<>
        <SourceBox label="XML" mode={mode} onMode={setMode} actions={<>{input && <button type="button" title="Empty this box" aria-label="Empty the XML box" onClick={() => setInput('')} className="fx-icon-btn"><X aria-hidden="true" /></button>}<SampleButton onClick={() => open(SAMPLE)} /></>}>
          {mode === 'file'
            ? <DropArea label="XML file" title="Drop an XML file here, or click to choose one" hint=".xml, .txt or .log" extensions={['.xml', '.txt', '.log']} onFiles={async ([file]) => open(await readTextFile(file))} />
            : <textarea {...PLAIN_TEXT} aria-label="XML" value={input} onChange={(e) => setInput(e.target.value)} placeholder="<fix><fields>…" className="fx-input block h-72 w-full resize-y !p-2.5 font-mono" />}
        </SourceBox>
        <PaneSection collapsible title="Options">
          <Row label="If it has mistakes"><Tabs label="If the XML has mistakes" value={style} onChange={setStyle} options={[{ id: 'regex', label: 'Format anyway' }, { id: 'dom', label: 'Stop' }]} /></Row>
          <Row label="Indent with"><Tabs label="Indent with" value={indent} onChange={(id) => { setIndent(id); relayout({ indent: id }); }} options={[{ id: '2', label: '2 spaces' }, { id: '4', label: '4 spaces' }, { id: 'tab', label: 'Tab' }]} /></Row>
          <Option label="Each attribute on its own line" checked={wrap === 'yes'} onChange={(on) => { setWrap(on ? 'yes' : 'no'); relayout({ wrap: on ? 'yes' : 'no' }); }} />
        </PaneSection>
      </>}
      leftTitle="XML" leftWidth={400}
      leftFooter={<div className="flex gap-2">
        <button type="button" onClick={() => run('format')} disabled={!input.trim()} title={input.trim() ? 'Ctrl+Enter' : 'Paste XML first'} className="fx-btn-primary flex-1"><CodeXml className="h-4 w-4" aria-hidden="true" /> Format</button>
        <button type="button" onClick={() => run('minify')} disabled={!input.trim()} title="Remove line breaks and spaces (Ctrl+Shift+M)" className="fx-btn-secondary"><Minimize2 className="h-4 w-4" aria-hidden="true" /> Minify</button>
      </div>}
    >
      {error && <div role="alert" className="rounded-2xl border border-bad/30 bg-[var(--card)] p-3 text-sm"><p className="font-semibold text-bad">This XML could not be read</p><p className="mt-1 break-words text-[var(--text-muted)]">{error}</p></div>}
      {!result ? !error && <EmptyState start icon={CodeXml} title="Readable XML appears here" onExample={() => open(SAMPLE)}>Paste XML or open a file, then press Format.</EmptyState> : <>
        <Panel
          collapsible title="Check" reveal={problems.map((p) => p.text).join()}
          badge={problems.length ? <>
            {check.errors.length > 0 && <span className="badge-danger"><XCircle className="h-3.5 w-3.5" aria-hidden="true" /> {some(check.errors.length, 'mistake')}</span>}
            {check.warnings.length > 0 && <span className="badge-warn"><AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" /> {some(check.warnings.length, 'warning')}</span>}
          </> : <span className="badge-success"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> No mistakes</span>}
        >
          <p className="text-sm text-[var(--text-muted)]">{check.kind === 'broken' ? 'The XML itself is broken, so nothing else was checked.' : check.kind === 'XML' ? 'The XML is well formed. FIX dictionaries and FIXatdl files are also checked for their content.' : `Read as: ${check.kind}.`}</p>
          {problems.length > 0 && <ul className="mt-1.5 max-h-48 overflow-y-auto text-sm">
            {problems.slice(0, 200).map(({ text, bad, line }, i) => {
              const Icon = bad ? XCircle : AlertTriangle;
              const said = <><Icon className={`mt-0.5 h-4 w-4 shrink-0 ${bad ? 'text-bad' : 'text-warn'}`} role="img" aria-label={bad ? 'Mistake:' : 'Warning:'} /><span className="min-w-0 flex-1 break-words">{text}</span></>;
              return <li key={i}>{line === undefined ? <span className="flex items-start gap-2 px-1.5 py-1">{said}</span>
                : <button type="button" title="Show this line" onClick={() => { setTarget(null); setTimeout(() => setTarget(line)); }} className="flex w-full cursor-pointer items-start gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-[var(--card-hover)]">{said}<span className="shrink-0 text-xs leading-5 text-[var(--text-muted)] underline">Line {line + 1}</span></button>}</li>;
            })}
            {problems.length > 200 && <li className="px-1.5 py-1 text-[var(--text-muted)]">The first 200 of {problems.length.toLocaleString('en-US')} are listed.</li>}
          </ul>}
          {(replaced.separators > 0 || replaced.others > 0) && <p className="mt-2 text-sm text-warn">{some(replaced.separators + replaced.others, 'character')} that XML does not allow {replaced.separators + replaced.others === 1 ? 'was' : 'were'} replaced. FIX separators became |.</p>}
        </Panel>
        <Panel
          flush title={`Result (${some(lines.length, 'line')}, ${formatBytes(size)})`}
          actions={<>
            <label className="relative block w-44"><Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
              <input ref={search} type="search" aria-label="Find in the result" placeholder="Find" value={query} onChange={(e) => { setQuery(e.target.value); setAt(0); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); move(e.shiftKey ? -1 : 1); } else if (e.key === 'Escape') setQuery(''); }} className="fx-input w-full !pl-9" /></label>
            {query.trim() && <>
              <span role="status" className="text-xs tabular-nums text-[var(--text-muted)]">{matches.length ? `${(at % matches.length) + 1} of ${matches.length}` : 'Not found'}</span>
              <button type="button" title="Previous (Shift+F3)" aria-label="Previous match" disabled={!matches.length} onClick={() => move(-1)} className="fx-icon-btn"><ChevronUp aria-hidden="true" /></button>
              <button type="button" title="Next (F3)" aria-label="Next match" disabled={!matches.length} onClick={() => move(1)} className="fx-icon-btn"><ChevronDown aria-hidden="true" /></button>
              <button type="button" title="Clear the search (Esc)" aria-label="Clear the search" onClick={() => setQuery('')} className="fx-icon-btn"><X aria-hidden="true" /></button>
            </>}
            {ends.size > 1 && <button type="button" title={closed.size ? 'Unfold everything' : 'Fold everything'} aria-label={closed.size ? 'Unfold everything' : 'Fold everything'} onClick={() => { setTarget(null); setFolded(closed.size ? new Set() : outline()); }} className="fx-icon-btn">{closed.size ? <ChevronsUpDown aria-hidden="true" /> : <ChevronsDownUp aria-hidden="true" />}</button>}
            <button type="button" title={copied ? 'Copied' : 'Copy'} aria-label="Copy the result" onClick={copy} className="fx-icon-btn">{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</button>
            <button type="button" title={`Download as formatted.xml, ${formatBytes(size)} (Ctrl+S)`} aria-label="Download the result" onClick={save} className="fx-icon-btn"><Download aria-hidden="true" /></button>
          </>}
        >
          <div ref={view} className="overflow-x-auto px-2 pb-2.5">
            <XmlLines lines={lines} rows={rows} ends={ends} folded={closed} onFold={fold} marks={byLine} active={active} target={target} issues={badLines} />
            {next < lines.length && <button type="button" onClick={() => setLimit(shown + LINES)} className="fx-btn-secondary mt-3">Show {some(Math.min(LINES, lines.length - next), 'line')} more</button>}
          </div>
        </Panel>
      </>}
    </Workspace>
  );
}
