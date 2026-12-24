'use client';

import { useState } from 'react';
import { Columns, GitCompare, Layers, RefreshCw } from 'lucide-react';
import PageTitle from '@/components/PageTitle';
import TagDetailsModal from '@/components/TagDetailsModal';
import { compareMessages, correlateLogs } from '@/lib/compareEngine';
import { useSharedLog } from '@/lib/useSharedLog';
import { useStoredState } from '@/lib/useStoredState';
import LogInput from './LogInput';
import LogReport from './LogReport';
import MessageReport from './MessageReport';

const MODES = [
  { id: 'message', label: 'Messages', icon: Layers },
  { id: 'file', label: 'Log Files', icon: Columns },
];

export default function ComparePage() {
  const [mode, setMode] = useStoredState('fixify-compare-mode', 'message');
  const [type, setType] = useStoredState('fixify-compare-type', 'values');
  const [delimiter, setDelimiter] = useStoredState('fixify-compare-delim', '|');
  const [msg1, setMsg1] = useStoredState('fixify-compare-msg1', '');
  const [msg2, setMsg2] = useStoredState('fixify-compare-msg2', '');
  const [log1, setLog1] = useStoredState('fixify-compare-f1', '');
  const [log2, setLog2] = useStoredState('fixify-compare-f2', '');
  const [source1, setSource1] = useStoredState('fixify-compare-inputType1', 'file');
  const [source2, setSource2] = useStoredState('fixify-compare-inputType2', 'file');
  const [pairs, setPairs] = useStoredState('fixify-compare-pairs', [], { parse: JSON.parse, format: JSON.stringify });
  const [pairIndex, setPairIndex] = useStoredState('fixify-compare-pairIndex', 0, { parse: (t) => Number(t) || 0 });
  const [logResult, setLogResult] = useState(null);
  const [activeTag, setActiveTag] = useState(null);
  const sharedLog = useSharedLog();

  const byMessage = mode === 'message';
  const ready = byMessage ? msg1.trim() && msg2.trim() : log1.trim() && log2.trim();

  const run = () => {
    if (byMessage) {
      setPairs(compareMessages(msg1, msg2, { delimiter, type }));
      setPairIndex(0);
    } else setLogResult(correlateLogs(log1, log2, delimiter));
  };

  const reset = () => {
    [setMsg1, setMsg2, setLog1, setLog2].forEach((set) => set(''));
    setPairs([]);
    setPairIndex(0);
    setLogResult(null);
  };

  return (
    <div className="mx-auto max-w-screen-2xl space-y-6">
      <div className="fx-page-header flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <PageTitle icon={GitCompare} title="Message Comparator" description="Compare messages field by field, or match transactions across two logs." />
        <button type="button" onClick={reset} className="fx-btn-secondary shrink-0" title="Reset"><RefreshCw className="h-3.5 w-3.5" /> Reset</button>
      </div>

      <div className="fx-toolbar">
        <div className="flex flex-wrap items-center gap-4">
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
              <select value={type} onChange={(e) => setType(e.target.value)} className="fx-input py-1.5">
                <option value="values">Tag &amp; Value</option>
                <option value="tags">Tag Presence Only</option>
              </select>
            </label>
          )}
          <label className="fx-section-label flex items-center gap-2">
            Delimiter
            <input type="text" value={delimiter} onChange={(e) => setDelimiter(e.target.value)} placeholder="Auto" maxLength={10} title="For example | or SOH. Leave empty to detect it." className="fx-input w-14 py-1.5 text-center" />
          </label>
        </div>
        <button type="button" onClick={run} disabled={!ready} className="fx-btn-primary" title={byMessage ? 'Run Comparison' : 'Correlate Files'}>
          <GitCompare className="h-3.5 w-3.5" /> {byMessage ? 'Compare' : 'Match logs'}
        </button>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {byMessage ? (
          <>
            <LogInput key="m1" label="FIX Message 1" value={msg1} onChange={setMsg1} placeholder="8=FIX.4.2|9=65|35=D|11=ORDER_001|…" delimiter={delimiter} />
            <LogInput key="m2" label="FIX Message 2" value={msg2} onChange={setMsg2} placeholder="8=FIX.4.2|9=68|35=D|11=ORDER_001|…" delimiter={delimiter} />
          </>
        ) : (
          <>
            <LogInput key="f1" label="Log File 1" value={log1} onChange={setLog1} source={source1} onSource={setSource1} sharedLog={sharedLog} placeholder="Paste log content here…" delimiter={delimiter} />
            <LogInput key="f2" label="Log File 2" value={log2} onChange={setLog2} source={source2} onSource={setSource2} sharedLog={sharedLog} placeholder="Paste log content here…" delimiter={delimiter} />
          </>
        )}
      </div>

      {byMessage && pairs.length > 0 && <MessageReport pairs={pairs} index={Math.min(pairIndex, pairs.length - 1)} onIndex={setPairIndex} delimiter={delimiter} onSelectTag={setActiveTag} />}
      {!byMessage && logResult && <LogReport result={logResult} delimiter={delimiter} />}

      {activeTag && <TagDetailsModal {...activeTag} isOpen onClose={() => setActiveTag(null)} onTagSelect={(tag) => setActiveTag({ ...activeTag, tag })} />}
    </div>
  );
}
