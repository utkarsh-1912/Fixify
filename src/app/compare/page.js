'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { Columns, GitCompare, Layers, RefreshCw } from 'lucide-react';
import Workspace, { EmptyState } from '@/components/Workspace';
import TagDetailsModal from '@/components/TagDetailsModal';
import { compareMessages, groupByTag } from '@/lib/compareEngine';
import { useSharedLog } from '@/lib/useSharedLog';
import { useStoredState } from '@/lib/useStoredState';
import FileReport from './FileReport';
import LogInput from './LogInput';
import MessageReport from './MessageReport';
import Loader from '@/components/Loader';
import SampleButton from '@/components/SampleButton';
import Tabs from '@/components/Tabs';
import { SAMPLE_FILES, SAMPLE_MESSAGES } from '@/lib/compareSamples';

const MODES = [
  { id: 'message', label: 'Messages', icon: Layers },
  { id: 'file', label: 'Files', icon: Columns },
];

/** Results saved by an older version were lined up differently, so they are left out. */
const readPairs = (text) => { const pairs = JSON.parse(text); return pairs.every((p) => p.tagDiff.moved) ? pairs : []; };

export default function ComparePage() {
  const [mode, setMode] = useStoredState('fixify-compare-mode', 'message');
  const [type, setType] = useStoredState('fixify-compare-type', 'values');
  const [delimiter, setDelimiter] = useStoredState('fixify-compare-delim', '|');
  const [msg1, setMsg1] = useStoredState('fixify-compare-msg1', '');
  const [msg2, setMsg2] = useStoredState('fixify-compare-msg2', '');
  const [log1, setLog1] = useStoredState('fixify-compare-f1', '');
  const [log2, setLog2] = useStoredState('fixify-compare-f2', '');
  const [name1, setName1] = useStoredState('fixify-compare-name1', '');
  const [name2, setName2] = useStoredState('fixify-compare-name2', '');
  const [source1, setSource1] = useStoredState('fixify-compare-inputType1', 'file');
  const [source2, setSource2] = useStoredState('fixify-compare-inputType2', 'file');
  const [pairs, setPairs] = useStoredState('fixify-compare-pairs', [], { parse: readPairs, format: JSON.stringify });
  const [pairIndex, setPairIndex] = useStoredState('fixify-compare-pairIndex', 0, { parse: (t) => Number(t) || 0 });
  const [files, setFiles] = useState(null); // what was compared last
  const [busy, startTransition] = useTransition();
  const [activeTag, setActiveTag] = useState(null);
  const sharedLog = useSharedLog();

  // The fields of the two messages behind the open tag, so a related field opens with its own values.
  const tagRows = useMemo(() => new Map(activeTag?.pair ? groupByTag(activeTag.pair.tagDiff.full).map((r) => [r.tag, r]) : []), [activeTag?.pair]);
  const openTag = (tag) => {
    const { val1, val2, mappedVal1, mappedVal2, values } = tagRows.get(String(tag)) ?? {};
    setActiveTag({ pair: activeTag.pair, version: activeTag.version, tag: String(tag), val1, val2, mappedVal1, mappedVal2, values });
  };
  const byMessage = mode === 'message';
  const ready = byMessage ? msg1.trim() && msg2.trim() : log1 && log2;

  // Two loaded files are compared at once, also after a reload or when one is replaced. Pasted text waits for the button.
  const automatic = !byMessage && source1 === 'file' && source2 === 'file' && Boolean(log1 && log2);
  const compareFiles = () => startTransition(() => setFiles({ text1: log1, text2: log2, name1: name1 || 'File 1', name2: name2 || 'File 2' }));
  useEffect(() => {
    if (automatic) startTransition(() => setFiles({ text1: log1, text2: log2, name1: name1 || 'File 1', name2: name2 || 'File 2' }));
  }, [automatic, log1, log2, name1, name2]);
  const stale = !byMessage && files && ready && (files.text1 !== log1 || files.text2 !== log2);

  // On a phone the results are below both messages: show them once they are there.
  const showResults = useRef(false);
  useEffect(() => {
    if (!showResults.current || !(byMessage ? pairs.length : files)) return;
    showResults.current = false;
    if (window.innerWidth >= 1024) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.querySelector('.ws-main')?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  }, [byMessage, pairs, files]);

  const run = () => {
    showResults.current = true;
    if (byMessage) {
      setPairs(compareMessages(msg1, msg2, { delimiter, type }));
      setPairIndex(0);
    } else compareFiles();
  };

  const loadSample = () => {
    showResults.current = true;
    if (byMessage) {
      const [first, second] = SAMPLE_MESSAGES;
      setMsg1(first);
      setMsg2(second);
      setDelimiter('|');
      setPairs(compareMessages(first, second, { delimiter: '|', type }));
      setPairIndex(0);
      return;
    }
    const [first, second] = SAMPLE_FILES; // two files are compared as soon as both are there
    setSource1('file');
    setSource2('file');
    setLog1(first.text);
    setName1(first.name);
    setLog2(second.text);
    setName2(second.name);
  };

  const untouched = ![msg1, msg2, log1, log2].some(Boolean) && !pairs.length && !files;
  const reset = () => {
    showResults.current = false;
    [setMsg1, setMsg2, setLog1, setLog2, setName1, setName2].forEach((set) => set(''));
    setPairs([]);
    setPairIndex(0);
    setFiles(null);
  };

  return (
    <Workspace
      id="compare"
      leftWidth={420}
      icon={GitCompare}
      title="Message Comparator"
      description="Compare messages field by field, or two files of any kind."
      actions={<button type="button" onClick={reset} disabled={untouched} className="fx-btn-secondary shrink-0" title={untouched ? 'Nothing to reset yet' : 'Reset comparison'} aria-label="Reset comparison"><RefreshCw className="h-3.5 w-3.5" /> Reset</button>}
      left={<>
      <section aria-label="Comparison" className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap sm:justify-between">
        <div className="fx-tabs-wide max-sm:col-span-2"><Tabs label="What to compare" options={MODES} value={mode} onChange={setMode} /></div>
        {byMessage && (
          <label className="flex items-center gap-2 text-sm font-medium">
            <span className="max-sm:sr-only">Mode</span>
            <select value={type} onChange={(e) => setType(e.target.value)} className="fx-input max-sm:w-full">
              <option value="values">Tags and values</option>
              <option value="tags">Tags only</option>
            </select>
          </label>
        )}
        <div className={`contents items-center gap-2 sm:flex ${byMessage ? 'basis-full' : ''}`}>
          {byMessage && (
            <label className="flex items-center gap-2 text-sm font-medium">
              Delimiter
              <input type="text" value={delimiter} onChange={(e) => setDelimiter(e.target.value)} placeholder="Auto" maxLength={10} title="For example | or SOH. Leave empty to detect it." className="fx-input w-14 !px-2 text-center font-mono max-sm:min-w-0 max-sm:flex-1" />
            </label>
          )}
          <span className="flex items-center gap-2 max-sm:col-span-2 sm:flex-1 sm:justify-between"><SampleButton onClick={loadSample} disabled={busy} />
          <button type="button" onClick={run} disabled={!ready || busy} className="fx-btn-primary max-sm:flex-1" title={!ready ? `Add two ${byMessage ? 'messages' : 'files'} first` : byMessage ? 'Run Comparison' : 'Compare Files'}>
            {busy ? <Loader className="h-3.5 w-3.5" /> : <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />} {busy ? 'Comparing…' : 'Compare'}
          </button></span>
        </div>
      </section>

        {byMessage ? (
          <>
            <LogInput key="m1" label="FIX Message 1" value={msg1} onChange={setMsg1} placeholder="8=FIX.4.2|9=65|35=D|11=ORDER_001|…" delimiter={delimiter} />
            <LogInput key="m2" label="FIX Message 2" value={msg2} onChange={setMsg2} placeholder="8=FIX.4.2|9=68|35=D|11=ORDER_001|…" delimiter={delimiter} />
          </>
        ) : (
          <>
            <LogInput key="f1" label="File 1" value={log1} fileName={name1} onChange={(text, name = '') => { setLog1(text); setName1(name); }} source={source1} onSource={setSource1} sharedLog={sharedLog} placeholder="Paste the content here…" />
            <LogInput key="f2" label="File 2" value={log2} fileName={name2} onChange={(text, name = '') => { setLog2(text); setName2(name); }} source={source2} onSource={setSource2} sharedLog={sharedLog} placeholder="Paste the content here…" />
          </>
        )}
      </>}
      right={activeTag && <TagDetailsModal docked {...activeTag} isOpen onClose={() => setActiveTag(null)} onTagSelect={openTag} present={tagRows} />}
      rightTitle={activeTag ? `Tag ${activeTag.tag}` : 'Field'}
      onCloseRight={() => setActiveTag(null)}
    >
      {(byMessage ? pairs.length === 0 : !files) && (
        <EmptyState start onExample={loadSample} icon={GitCompare} title={byMessage ? 'Add two messages to compare' : 'Add two files to compare'}>
          {byMessage ? 'Every field is lined up, with the differences marked. Click a field to see what it means.' : 'Any text files work. Two FIX logs also get a view by order.'}
        </EmptyState>
      )}
      {byMessage && pairs.length > 0 && <MessageReport pairs={pairs} index={Math.min(pairIndex, pairs.length - 1)} onIndex={setPairIndex} delimiter={delimiter} onSelectTag={setActiveTag} />}
      {stale && !busy && <p role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-2 text-sm">The files changed since this comparison. <button type="button" onClick={run} className="fx-btn-primary fx-btn-sm">Compare again</button></p>}
      {!byMessage && files && <FileReport files={files} onSelectTag={setActiveTag} />}
    </Workspace>
  );
}
