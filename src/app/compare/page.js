'use client';

import { useEffect, useState, useTransition } from 'react';
import { Columns, GitCompare, Layers, RefreshCw } from 'lucide-react';
import Workspace, { EmptyState } from '@/components/Workspace';
import TagDetailsModal from '@/components/TagDetailsModal';
import { compareMessages } from '@/lib/compareEngine';
import { useSharedLog } from '@/lib/useSharedLog';
import { useStoredState } from '@/lib/useStoredState';
import FileReport from './FileReport';
import LogInput from './LogInput';
import MessageReport from './MessageReport';
import Loader from '@/components/Loader';

const MODES = [
  { id: 'message', label: 'Messages', icon: Layers },
  { id: 'file', label: 'Files', icon: Columns },
];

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
  const [pairs, setPairs] = useStoredState('fixify-compare-pairs', [], { parse: JSON.parse, format: JSON.stringify });
  const [pairIndex, setPairIndex] = useStoredState('fixify-compare-pairIndex', 0, { parse: (t) => Number(t) || 0 });
  const [files, setFiles] = useState(null); // what was compared last
  const [busy, startTransition] = useTransition();
  const [activeTag, setActiveTag] = useState(null);
  const sharedLog = useSharedLog();

  const byMessage = mode === 'message';
  const ready = byMessage ? msg1.trim() && msg2.trim() : log1 && log2;

  // Two loaded files are compared at once, also after a reload or when one is replaced. Pasted text waits for the button.
  const automatic = !byMessage && source1 === 'file' && source2 === 'file' && Boolean(log1 && log2);
  const compareFiles = () => startTransition(() => setFiles({ text1: log1, text2: log2, name1: name1 || 'File 1', name2: name2 || 'File 2' }));
  useEffect(() => {
    if (automatic) startTransition(() => setFiles({ text1: log1, text2: log2, name1: name1 || 'File 1', name2: name2 || 'File 2' }));
  }, [automatic, log1, log2, name1, name2]);
  const stale = !byMessage && files && ready && (files.text1 !== log1 || files.text2 !== log2);

  const run = () => {
    if (byMessage) {
      setPairs(compareMessages(msg1, msg2, { delimiter, type }));
      setPairIndex(0);
    } else compareFiles();
  };

  const reset = () => {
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
      actions={<button type="button" onClick={reset} className="fx-btn-secondary shrink-0" title="Reset"><RefreshCw className="h-3.5 w-3.5" /> Reset</button>}
      left={<>
      <section aria-label="Comparison" className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="fx-tab-group">
            {MODES.map((m) => (
              <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => setMode(m.id)} className={`fx-tab${mode === m.id ? ' active' : ''}`}>
                <m.icon className="h-3.5 w-3.5" /> {m.label}
              </button>
            ))}
          </div>
          {byMessage && (
            <label className="fx-section-label flex items-center gap-2">
              Compare
              <select value={type} onChange={(e) => setType(e.target.value)} className="fx-input">
                <option value="values">Tag &amp; Value</option>
                <option value="tags">Tag Presence Only</option>
              </select>
            </label>
          )}
          {byMessage && (
            <label className="fx-section-label flex items-center gap-2">
              Delimiter
              <input type="text" value={delimiter} onChange={(e) => setDelimiter(e.target.value)} placeholder="Auto" maxLength={10} title="For example | or SOH. Leave empty to detect it." className="fx-input w-14 !px-2 py-1.5 text-center" />
            </label>
          )}
        </div>
        <button type="button" onClick={run} disabled={!ready || busy} className="fx-btn-primary" title={!ready ? `Add two ${byMessage ? 'messages' : 'files'} first` : byMessage ? 'Run Comparison' : 'Compare Files'}>
          {busy ? <Loader className="h-3.5 w-3.5" /> : <GitCompare className="h-3.5 w-3.5" />} {busy ? 'Comparing…' : 'Compare'}
        </button>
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
      right={activeTag && <TagDetailsModal docked {...activeTag} isOpen onClose={() => setActiveTag(null)} onTagSelect={(tag) => setActiveTag({ ...activeTag, tag })} />}
      rightTitle={activeTag ? `Tag ${activeTag.tag}` : 'Field'}
      onCloseRight={() => setActiveTag(null)}
    >
      {(byMessage ? pairs.length === 0 : !files) && (
        <EmptyState start icon={GitCompare} title={byMessage ? 'Add two messages to compare' : 'Add two files to compare'}>
          {byMessage ? 'Every field is lined up, with the differences marked. Click a field to see what it means.' : 'Any text files work. Two FIX logs also get a view by order.'}
        </EmptyState>
      )}
      {byMessage && pairs.length > 0 && <MessageReport pairs={pairs} index={Math.min(pairIndex, pairs.length - 1)} onIndex={setPairIndex} delimiter={delimiter} onSelectTag={setActiveTag} />}
      {stale && !busy && <p role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-2 text-sm">The files changed since this comparison. <button type="button" onClick={run} className="fx-btn-primary fx-btn-sm">Compare again</button></p>}
      {!byMessage && files && <FileReport files={files} onSelectTag={setActiveTag} />}
    </Workspace>
  );
}
