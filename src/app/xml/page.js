'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Braces, Check, CheckCircle2, ChevronDown, ChevronUp, Copy, Download, Minimize2, RotateCcw, Search, XCircle } from 'lucide-react';
import DropArea from '@/components/DropArea';
import { Field } from '@/components/Option';
import Panel from '@/components/Panel';
import SampleButton from '@/components/SampleButton';
import SourceBox from '@/components/SourceBox';
import Workspace, { EmptyState, PaneSection } from '@/components/Workspace';
import { copyText } from '@/lib/copyText';
import { readTextFile } from '@/lib/readTextFile';
import { useStoredState } from '@/lib/useStoredState';
import { checkXml, cleanXml, formatLoose, formatStrict, minifyXml } from '@/lib/xmlTools';
import { PLAIN_TEXT } from '@/lib/plainText';

const LINES = 2000; // drawn at once
const SAMPLE = '<fix major="4" minor="4"><fields><field number="5001" name="DeskCode" type="STRING"/><field number="5002" name="AlgoFamily" type="CHAR"><value enum="V" description="VWAP"/><value enum="T" description="TWAP"/></field><field number="5002" name="Trader &amp; Desk"/></fields></fix>';
const some = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

/** One line with its tags told apart from its text, and the found words marked. */
function Line({ text, found, active }) {
  const pieces = [];
  const marks = found || [];
  const add = (from, to, tag) => {
    let at = from;
    for (const m of marks) {
      const a = Math.max(at, m.at);
      const b = Math.min(to, m.end);
      if (a >= b) continue;
      if (a > at) pieces.push([at, a, tag]);
      pieces.push([a, b, tag, m]);
      at = b;
    }
    if (at < to) pieces.push([at, to, tag]);
  };
  let last = 0;
  for (const m of text.matchAll(/<[^>]*>/g)) { if (m.index > last) add(last, m.index, false); add(m.index, m.index + m[0].length, true); last = m.index + m[0].length; }
  if (last < text.length) add(last, text.length, false);
  return <div className="min-h-[1.5em]">{pieces.map(([a, b, tag, mark]) => {
    const look = tag ? 'text-[var(--text-muted)]' : 'font-medium text-[var(--foreground)]';
    return mark
      ? <mark key={a} data-active={mark === active || undefined} className={`rounded-sm ${mark === active ? 'bg-[var(--primary)] text-[var(--background)]' : 'bg-[var(--primary-faint)] text-[var(--foreground)] underline'}`}>{text.slice(a, b)}</mark>
      : <span key={a} className={look}>{text.slice(a, b)}</span>;
  })}</div>;
}

export default function XmlPage() {
  const [input, setInput] = useStoredState('fixify-xml-input', '');
  const [result, setResult] = useStoredState('fixify-xml-formatted', '');
  const [style, setStyle] = useStoredState('fixify-xml-mode', 'regex'); // 'dom' stops at mistakes, 'regex' does not
  const [mode, setMode] = useState('paste');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const [limit, setLimit] = useState(LINES);
  const [copied, setCopied] = useState(false);
  const search = useRef(null);
  const view = useRef(null);

  const run = (kind, text = input) => {
    if (!text.trim()) return;
    setLimit(LINES);
    setAt(0);
    setError('');
    try { setResult(kind === 'minify' ? minifyXml(text) : style === 'dom' ? formatStrict(text) : formatLoose(text)); } catch (e) { setResult(''); setError(e.message); }
  };
  const open = (text) => { setInput(text); setMode('paste'); setQuery(''); run('format', text); };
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
  const shown = Math.max(limit, active ? active.line + 50 : 0);
  const move = (by) => matches.length && setAt((n) => (n + by + matches.length) % matches.length);

  useEffect(() => { if (active) view.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'center' }); }, [active]);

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
      id="xml" icon={Braces} title="XML Formatter" description="Make XML readable and find mistakes in it, with extra checks for FIX dictionaries and strategy files."
      actions={(input || result) && <button type="button" title="Reset" aria-label="Reset" onClick={clear} className="fx-icon-btn"><RotateCcw aria-hidden="true" /></button>}
      left={<>
        <SourceBox label="XML" mode={mode} onMode={setMode} actions={<SampleButton onClick={() => open(SAMPLE)} />}>
          {mode === 'file'
            ? <DropArea label="XML file" title="Drop an XML file here, or click to choose one" hint=".xml, .txt or .log" extensions={['.xml', '.txt', '.log']} onFiles={async ([file]) => open(await readTextFile(file))} />
            : <textarea {...PLAIN_TEXT} aria-label="XML" value={input} onChange={(e) => setInput(e.target.value)} placeholder="<fix><fields>…" className="fx-input block h-72 w-full resize-y !p-2.5 font-mono" />}
        </SourceBox>
        <PaneSection title="If the XML has mistakes">
          <Field label="What to do"><select value={style} onChange={(e) => setStyle(e.target.value)} className="fx-input w-full"><option value="regex">Format it anyway</option><option value="dom">Stop and show the mistake</option></select></Field>
        </PaneSection>
      </>}
      leftTitle="XML" leftWidth={400}
      leftFooter={<div className="flex gap-2">
        <button type="button" onClick={() => run('format')} disabled={!input.trim()} title={input.trim() ? 'Ctrl+Enter' : 'Paste XML first'} className="fx-btn-primary flex-1"><Braces className="h-4 w-4" aria-hidden="true" /> Format</button>
        <button type="button" onClick={() => run('minify')} disabled={!input.trim()} title="Remove line breaks and spaces (Ctrl+Shift+M)" className="fx-btn-secondary"><Minimize2 className="h-4 w-4" aria-hidden="true" /> Minify</button>
      </div>}
    >
      {error && <div role="alert" className="rounded-2xl border border-bad/30 bg-[var(--card)] p-3 text-sm"><p className="font-semibold text-bad">This XML could not be read</p><p className="mt-1 break-words text-[var(--text-muted)]">{error}</p></div>}
      {!result ? !error && <EmptyState start icon={Braces} title="Readable XML appears here" onExample={() => open(SAMPLE)}>Paste XML or open a file, then press Format.</EmptyState> : <>
        <Panel
          collapsible title="Check"
          actions={check.errors.length ? <span className="flex items-center gap-1.5 text-sm text-bad"><XCircle className="h-4 w-4" aria-hidden="true" /> {some(check.errors.length, 'mistake')}</span> : <span className="flex items-center gap-1.5 text-sm text-ok"><CheckCircle2 className="h-4 w-4" aria-hidden="true" /> No mistakes</span>}
        >
          <p className="text-sm text-[var(--text-muted)]">{check.kind === 'broken' ? 'The XML itself is broken, so nothing else was checked.' : check.kind === 'XML' ? 'The XML is well formed. FIX dictionaries and FIXatdl files are also checked for their content.' : `Read as: ${check.kind}.`}</p>
          {(check.errors.length > 0 || check.warnings.length > 0) && <ul className="mt-2 max-h-48 space-y-1.5 overflow-y-auto text-sm">
            {[...check.errors.map((t) => [t, true]), ...check.warnings.map((t) => [t, false])].slice(0, 200).map(([text, bad], i) => <li key={i} className="flex items-start gap-2 break-words">{bad ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-bad" role="img" aria-label="Mistake:" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" role="img" aria-label="Warning:" />}<span className="min-w-0">{text}</span></li>)}
          </ul>}
          {(replaced.separators > 0 || replaced.others > 0) && <p className="mt-2 text-sm text-warn">{some(replaced.separators + replaced.others, 'character')} that XML does not allow {replaced.separators + replaced.others === 1 ? 'was' : 'were'} replaced. FIX separators became |.</p>}
        </Panel>
        <Panel
          flush title={`Result (${some(lines.length, 'line')})`}
          actions={<>
            <label className="relative block w-44"><Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
              <input ref={search} type="search" aria-label="Find in the result" placeholder="Find" value={query} onChange={(e) => { setQuery(e.target.value); setAt(0); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); move(e.shiftKey ? -1 : 1); } else if (e.key === 'Escape') setQuery(''); }} className="fx-input w-full !pl-9" /></label>
            {query.trim() && <>
              <span role="status" className="text-xs tabular-nums text-[var(--text-muted)]">{matches.length ? `${(at % matches.length) + 1} of ${matches.length}` : 'Not found'}</span>
              <button type="button" title="Previous (Shift+F3)" aria-label="Previous match" disabled={!matches.length} onClick={() => move(-1)} className="fx-icon-btn"><ChevronUp aria-hidden="true" /></button>
              <button type="button" title="Next (F3)" aria-label="Next match" disabled={!matches.length} onClick={() => move(1)} className="fx-icon-btn"><ChevronDown aria-hidden="true" /></button>
            </>}
            <button type="button" title={copied ? 'Copied' : 'Copy'} aria-label="Copy the result" onClick={copy} className="fx-icon-btn">{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</button>
            <button type="button" title="Download (Ctrl+S)" aria-label="Download the result" onClick={save} className="fx-icon-btn"><Download aria-hidden="true" /></button>
          </>}
        >
          <div ref={view} className="overflow-x-auto whitespace-pre-wrap break-words px-2.5 pb-2.5 font-mono text-xs leading-relaxed">
            {lines.slice(0, shown).map((text, i) => <Line key={i} text={text} found={byLine.get(i)} active={active} />)}
            {lines.length > shown && <button type="button" onClick={() => setLimit(shown + LINES)} className="fx-btn-secondary mt-3">Show {some(Math.min(LINES, lines.length - shown), 'line')} more</button>}
          </div>
        </Panel>
      </>}
    </Workspace>
  );
}
