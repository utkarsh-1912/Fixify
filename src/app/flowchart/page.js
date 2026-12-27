'use client';

import { copyText } from '@/lib/copyText';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { ReactFlowProvider, getNodesBounds, getViewportForBounds, useReactFlow } from 'reactflow';
import { toPng } from 'html-to-image';
import { ArrowDownUp, ArrowRightLeft, Circle, CircleDot, Code2, Diamond, Download, Flag, ImageDown, ListOrdered, Network, PencilRuler, Plus, Redo2, Save, Square, Trash2, Undo2, Upload, X } from 'lucide-react';
import Dialog from '@/components/Dialog';
import LogSource from '@/components/LogSource';
import MessageDetails from '@/components/MessageDetails';
import Pager from '@/components/Pager';
import Tabs from '@/components/Tabs';
import Workspace, { EmptyState } from '@/components/Workspace';
import { FLOW_SCENARIOS } from '@/lib/flowScenarios';
import { chartDirection, chartSteps, chartToMermaid, filterSequence, historyReducer, layoutChart, newHistory, readChart, readSequence, sequenceToChart, sequenceToMermaid } from '@/lib/flowDiagram';
import ChartView, { DRAG_TYPE } from './ChartView';
import Player from './Player';
import SequenceView from './SequenceView';

const KEYS = {
  nodes: 'fixify-flowchart-nodes', edges: 'fixify-flowchart-edges', templates: 'fixify-flowchart-user-templates',
  scenario: 'fixify-flowchart-activeScenario', mode: 'fixify-flowchart-mode', log: 'fixify-flowchart-log',
};
const SAVED_LOG_LIMIT = 500_000; // characters
const EMPTY = { nodes: [], edges: [] };
const MODES = [{ id: 'sequence', label: 'Sequence', icon: ListOrdered }, { id: 'chart', label: 'Flowchart', icon: Network }];
const PALETTE = [
  { type: 'start', label: 'Start', icon: Circle }, { type: 'process', label: 'Step', icon: Square }, { type: 'decision', label: 'Decision', icon: Diamond },
  { type: 'milestone', label: 'Milestone', icon: Flag }, { type: 'end', label: 'End', icon: CircleDot },
];

const readJson = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const save = (href, name) => Object.assign(document.createElement('a'), { href, download: name }).click();

function FlowPage() {
  const flow = useReactFlow();
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState('sequence');
  const [notice, setNotice] = useState(null); // { text, bad }

  const [log, setLog] = useState(null); // { text, name }
  const [scenario, setScenario] = useState('');
  const [filter, setFilter] = useState({ order: '', heartbeats: true, problems: false });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);
  const [message, setMessage] = useState(null);

  const [history, dispatch] = useReducer(historyReducer, EMPTY, newHistory);
  const [templates, setTemplates] = useState({});
  const [picked, setPicked] = useState({ nodes: [], edges: [] });
  const [fitKey, setFitKey] = useState(0);
  const [naming, setNaming] = useState(null);

  const [step, setStep] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState('1000');
  const sheet = useRef(null);
  const fileInput = useRef(null);
  const latest = useRef(null);

  const chart = history.present;
  const sequence = useMemo(() => readSequence(log?.text), [log]);
  const matching = useMemo(() => filterSequence(sequence.messages, filter), [sequence, filter]);
  const pageCount = Math.max(1, Math.ceil(matching.length / pageSize));
  const shown = useMemo(() => matching.slice((page - 1) * pageSize, page * pageSize), [matching, page, pageSize]);
  const shownParties = useMemo(() => sequence.parties.filter((p) => shown.some((m) => m.from === p || m.to === p)), [sequence, shown]);
  // Moving a box changes the chart many times a second, so the steps are only worked out while playing.
  const steps = useMemo(() => (mode === 'chart' && step >= 0 ? chartSteps(chart) : []), [mode, step, chart]);
  const isChart = mode === 'chart';
  const count = isChart ? chart.nodes.length : shown.length;

  const stop = useCallback(() => { setPlaying(false); setStep(-1); }, []);
  const say = (text, bad = false) => setNotice({ text, bad });
  useEffect(() => {
    if (!notice || notice.bad) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  /* What was open last time. The chart and templates of older versions are read too. */
  useEffect(() => {
    const saved = readChart({ nodes: readJson(KEYS.nodes), edges: readJson(KEYS.edges) ?? [] });
    if (saved?.nodes.length) { dispatch({ type: 'set', change: saved }); setFitKey((k) => k + 1); }
    const own = readJson(KEYS.templates);
    if (own && typeof own === 'object') setTemplates(own);
    const savedLog = readJson(KEYS.log);
    if (typeof savedLog?.text === 'string') setLog({ text: savedLog.text, name: String(savedLog.name) });
    setScenario(localStorage.getItem(KEYS.scenario) ?? '');
    setMode(localStorage.getItem(KEYS.mode) ?? (saved?.nodes.length ? 'chart' : 'sequence'));
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const store = () => {
      const plain = readChart(chart);
      localStorage.setItem(KEYS.nodes, JSON.stringify(plain.nodes));
      localStorage.setItem(KEYS.edges, JSON.stringify(plain.edges));
    };
    // Dragging changes the chart many times a second, so saving waits a moment, but never past leaving the page.
    let saved = false;
    const timer = setTimeout(() => { saved = true; store(); }, 300);
    const leave = () => { if (!saved) store(); };
    window.addEventListener('pagehide', leave);
    return () => { clearTimeout(timer); window.removeEventListener('pagehide', leave); latest.current = saved ? null : store; };
  }, [ready, chart]);
  useEffect(() => () => latest.current?.(), []); // going to another tool: write what was still waiting
  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(KEYS.mode, mode);
    localStorage.setItem(KEYS.scenario, scenario);
  }, [ready, mode, scenario]);
  useEffect(() => {
    if (!ready) return;
    if (log && log.text.length <= SAVED_LOG_LIMIT) localStorage.setItem(KEYS.log, JSON.stringify(log));
    else localStorage.removeItem(KEYS.log);
  }, [ready, log]);

  const switchMode = (next) => { stop(); setNotice(null); setMode(next); };
  const changeFilter = (part) => { stop(); setPage(1); setFilter((f) => ({ ...f, ...part })); };

  const loadLog = (text, name, id = '') => {
    stop();
    setMessage(null);
    setNotice(null);
    setPage(1);
    setFilter({ order: '', heartbeats: true, problems: false });
    setScenario(id);
    setLog({ text, name });
  };
  const openChart = (next, id = '') => {
    stop();
    dispatch({ type: 'commit', change: next });
    setScenario(id);
    setPicked({ nodes: [], edges: [] });
    setFitKey((k) => k + 1);
  };
  const openScenario = ({ id, name, text }) => (isChart ? openChart(sequenceToChart(readSequence(text).messages), id) : loadLog(text, name, id));
  const editAsChart = () => { openChart(sequenceToChart(shown)); setMode('chart'); };

  const addShape = useCallback((type, position) => {
    const { label } = PALETTE.find((p) => p.type === type);
    dispatch({ type: 'commit', change: (c) => {
      const last = c.nodes.at(-1);
      const down = chartDirection(c) === 'TB';
      const next = last && (down ? { x: last.position.x, y: last.position.y + 110 } : { x: last.position.x + 250, y: last.position.y });
      const at = position ?? next ?? { x: 0, y: 0 };
      return { ...c, nodes: [...c.nodes.map((n) => ({ ...n, selected: false })), { id: crypto.randomUUID(), type, position: at, data: { label }, selected: true, ...(down ? { sourcePosition: 'bottom', targetPosition: 'top' } : {}) }] };
    } });
    if (!position) setFitKey((k) => k + 1);
    setScenario('');
  }, []);
  const remove = useCallback(() => dispatch({ type: 'commit', change: (c) => {
    const gone = new Set(c.nodes.filter((n) => n.selected).map((n) => n.id));
    return { nodes: c.nodes.filter((n) => !gone.has(n.id)), edges: c.edges.filter((e) => !e.selected && !gone.has(e.source) && !gone.has(e.target)) };
  } }), []);
  const arrange = (to) => { dispatch({ type: 'commit', change: (c) => layoutChart(c, to) }); setFitKey((k) => k + 1); };

  useEffect(() => {
    if (!isChart) return;
    const onKey = (e) => {
      if (e.target.closest?.('input, textarea, select, [role="dialog"]')) return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (key === 'z' || key === 'y')) { e.preventDefault(); dispatch({ type: key === 'y' || e.shiftKey ? 'redo' : 'undo' }); }
      if (key === 'delete' || key === 'backspace') { if (picked.nodes.length || picked.edges.length) { e.preventDefault(); remove(); } }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isChart, picked, remove]);

  const saveTemplates = (next) => { setTemplates(next); localStorage.setItem(KEYS.templates, JSON.stringify(next)); };

  const copyMermaid = async () => {
    try {
      await copyText(isChart ? chartToMermaid(chart) : sequenceToMermaid(shown));
      say('Mermaid code copied.');
    } catch { say('The browser did not allow copying.', true); }
  };
  const exportImage = async () => {
    const background = getComputedStyle(document.body).getPropertyValue(isChart ? '--background' : '--card').trim();
    try {
      let url;
      if (isChart) {
        const bounds = getNodesBounds(flow.getNodes());
        const width = Math.min(8000, Math.ceil(bounds.width + 120)), height = Math.min(8000, Math.ceil(bounds.height + 120));
        const { x, y, zoom } = getViewportForBounds(bounds, width, height, 0.05, 1, 0.02);
        url = await toPng(document.querySelector('.react-flow__viewport'), { backgroundColor: background, width, height, style: { width: `${width}px`, height: `${height}px`, transform: `translate(${x}px, ${y}px) scale(${zoom})` } });
      } else url = await toPng(sheet.current, { backgroundColor: background });
      save(url, isChart ? 'flowchart.png' : 'sequence.png');
    } catch (err) { say(`The image could not be made: ${err.message || 'unknown error'}`, true); }
  };
  const exportJson = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(readChart(chart), null, 2)], { type: 'application/json' }));
    save(url, 'trading-flow.json');
    URL.revokeObjectURL(url);
  };
  const importJson = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    let next = null;
    try { next = readChart(JSON.parse(await file.text())); } catch { /* reported below */ }
    if (!next?.nodes.length) return say(`"${file.name}" is not a flowchart file.`, true);
    openChart(next);
    setMode('chart');
  };

  const node = isChart && picked.nodes.length === 1 && chart.nodes.find((n) => n.id === picked.nodes[0]);
  const edge = isChart && !picked.nodes.length && picked.edges.length === 1 && chart.edges.find((e) => e.id === picked.edges[0]);
  const onSelect = useCallback(({ nodes, edges }) => setPicked((p) => {
    const next = { nodes: nodes.map((n) => n.id), edges: edges.map((e) => e.id) };
    return next.nodes.join() === p.nodes.join() && next.edges.join() === p.edges.join() ? p : next;
  }), []);
  const patch = (kind, id, change) => dispatch({ type: 'commit', change: (c) => ({ ...c, [kind]: c[kind].map((x) => (x.id === id ? change(x) : x)) }) });
  const unselect = () => dispatch({ type: 'set', change: (c) => ({ nodes: c.nodes.map((n) => ({ ...n, selected: false })), edges: c.edges.map((e) => ({ ...e, selected: false })) }) });

  const scenarioList = (
    <section aria-label="Scenarios" className="space-y-2">
      <h3 className="text-xs font-semibold">Ready-made scenarios</h3>
      <div className="flex flex-wrap gap-1.5">
        {FLOW_SCENARIOS.map((s) => <button key={s.id} type="button" aria-pressed={scenario === s.id} onClick={() => openScenario(s)} className={`fx-tab border border-[var(--border)]${scenario === s.id ? ' active' : ''}`}>{s.name}</button>)}
      </div>
    </section>
  );

  let right = null, rightTitle = 'Details', closeRight;
  if (!isChart && message) {
    rightTitle = message.name;
    closeRight = () => setMessage(null);
    right = <>
      {message.errors.length > 0 && <ul className="space-y-1 text-xs text-bad">{message.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
      <MessageDetails text={message.text} />
    </>;
  } else if (node) {
    rightTitle = 'Box';
    closeRight = unselect;
    right = <>
      <section aria-label="Box settings" className="space-y-3">
      <label className="block space-y-1 text-xs font-semibold">Text
        <input key={node.id + node.data.label} defaultValue={node.data.label} maxLength={200} onBlur={(e) => { const label = e.target.value.trim(); if (label && label !== node.data.label) patch('nodes', node.id, (n) => ({ ...n, data: { ...n.data, label } })); }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} className="fx-input w-full font-normal" />
      </label>
      <label className="block space-y-1 text-xs font-semibold">Shape
        <select value={node.type} onChange={(e) => patch('nodes', node.id, (n) => ({ ...n, type: e.target.value }))} className="fx-input w-full cursor-pointer font-normal">
          {PALETTE.map((p) => <option key={p.type} value={p.type}>{p.label}</option>)}
        </select>
      </label>
      <button type="button" onClick={remove} className="fx-btn-secondary"><Trash2 className="h-3.5 w-3.5" /> Delete box</button>
      </section>
      {node.data.raw && <MessageDetails text={node.data.raw} />}
    </>;
  } else if (edge) {
    rightTitle = 'Arrow';
    closeRight = unselect;
    right = <section aria-label="Arrow settings" className="space-y-3">
      <label className="block space-y-1 text-xs font-semibold">Text on the arrow
        <input key={edge.id} defaultValue={edge.label} maxLength={200} onBlur={(e) => { const label = e.target.value.trim(); if (label !== edge.label) patch('edges', edge.id, (x) => ({ ...x, label })); }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} className="fx-input w-full font-normal" />
      </label>
      <button type="button" onClick={remove} className="fx-btn-secondary"><Trash2 className="h-3.5 w-3.5" /> Delete arrow</button>
    </section>;
  }

  return (
    <Workspace
      id="flowchart" icon={Network} title="Flowchart Maker" description="See a FIX log as a conversation, or draw your own flow."
      actions={<>
        <Tabs label="Diagram type" options={MODES} value={mode} onChange={switchMode} />
        {isChart && <>
          <button type="button" title="Open a flowchart file" onClick={() => fileInput.current.click()} className="fx-btn-secondary"><Upload className="h-4 w-4" /> Open file</button>
          <button type="button" title="Save as a file" disabled={!count} onClick={exportJson} className="fx-btn-secondary"><Download className="h-4 w-4" /> Save file</button>
        </>}
        <button type="button" title="Save as an image" disabled={!count} onClick={exportImage} className="fx-btn-secondary"><ImageDown className="h-4 w-4" /> Save image</button>
        <button type="button" title="Copy as Mermaid code" disabled={!count} onClick={copyMermaid} className="fx-btn-secondary"><Code2 className="h-4 w-4" /> Copy Mermaid</button>
      </>}
      leftTitle={isChart ? 'Build' : 'Log'}
      left={isChart ? <>
        <section aria-label="Shapes" className="space-y-2">
          <h3 className="text-xs font-semibold">Shapes</h3>
          <div className="grid grid-cols-2 gap-1.5">
            {PALETTE.map(({ type, label, icon: Icon }) => (
              <button key={type} type="button" draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, type); e.dataTransfer.effectAllowed = 'move'; }} onClick={() => addShape(type)} title={`Click or drag to add: ${label}`} className="flex cursor-grab items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 text-left text-xs font-medium hover:bg-[var(--card-hover)]">
                <Icon className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" /> {label}
              </button>
            ))}
          </div>
          <p className="text-xs text-[var(--text-muted)]">Drag from the dot on one box to another to draw an arrow. Double-click a box to change its text.</p>
        </section>
        {scenarioList}
        <section aria-label="Your templates" className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold">Your templates</h3>
            <button type="button" className="fx-icon-btn" disabled={!count} title="Save this chart as a template" aria-label="Save this chart as a template" onClick={() => setNaming('')}><Plus className="h-4 w-4" /></button>
          </div>
          {Object.keys(templates).length === 0 && <p className="text-xs text-[var(--text-muted)]">None yet.</p>}
          {Object.entries(templates).map(([name, value]) => (
            <div key={name} className="flex items-center gap-1">
              <button type="button" aria-pressed={scenario === `user-${name}`} onClick={() => { const next = readChart(value); if (next) openChart(next, `user-${name}`); else say(`"${name}" could not be read.`, true); }} className={`fx-tab min-w-0 flex-1 truncate border border-[var(--border)] !justify-start${scenario === `user-${name}` ? ' active' : ''}`}>{name}</button>
              <button type="button" className="fx-icon-btn" title={`Delete ${name}`} aria-label={`Delete ${name}`} onClick={() => { const next = { ...templates }; delete next[name]; saveTemplates(next); if (scenario === `user-${name}`) setScenario(''); }}><X className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </section>
      </> : <>
        <LogSource title="Choose a log" log={log} detail={`${sequence.total.toLocaleString('en-US')} messages`} onLoad={(text, name) => loadLog(text, name)} action="Draw" placeholder="Paste FIX messages, one per line" />
        {scenarioList}
        {sequence.messages.length > 0 && (
          <section aria-label="Show" className="space-y-2">
            <h3 className="text-xs font-semibold">Show</h3>
            {sequence.orders.length > 0 && (
              <select aria-label="Order" value={filter.order} onChange={(e) => changeFilter({ order: e.target.value })} className="fx-input w-full cursor-pointer">
                <option value="">All orders ({sequence.orders.length.toLocaleString('en-US')})</option>
                {sequence.orders.slice(0, 1000).map((o) => <option key={o.id} value={o.id}>{[o.name, o.symbol].filter(Boolean).join(', ')} ({o.count})</option>)}
              </select>
            )}
            <label className="flex cursor-pointer items-center gap-2 text-xs"><input type="checkbox" checked={filter.heartbeats} onChange={(e) => changeFilter({ heartbeats: e.target.checked })} /> Heartbeats</label>
            <label className="flex cursor-pointer items-center gap-2 text-xs"><input type="checkbox" checked={filter.problems} onChange={(e) => changeFilter({ problems: e.target.checked })} /> Only rejects and errors</label>
          </section>
        )}
      </>}
      right={right} rightTitle={rightTitle} onCloseRight={closeRight}
    >
      <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={importJson} aria-label="Flowchart file" />
      {notice && (
        <p role="status" className={`flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs ${notice.bad ? 'text-bad' : ''}`}>
          {notice.text} <button type="button" className="fx-icon-btn" aria-label="Dismiss" onClick={() => setNotice(null)}><X className="h-3.5 w-3.5" /></button>
        </p>
      )}

      {isChart ? <>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Edit" className="flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--card)] px-2 py-1">
            <button type="button" className="fx-icon-btn" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!history.past.length} onClick={() => dispatch({ type: 'undo' })}><Undo2 className="h-4 w-4" /></button>
            <button type="button" className="fx-icon-btn" title="Redo (Ctrl+Y)" aria-label="Redo" disabled={!history.future.length} onClick={() => dispatch({ type: 'redo' })}><Redo2 className="h-4 w-4" /></button>
            <button type="button" className="fx-icon-btn" title="Arrange left to right" aria-label="Arrange left to right" disabled={!count} onClick={() => arrange('LR')}><ArrowRightLeft className="h-4 w-4" /></button>
            <button type="button" className="fx-icon-btn" title="Arrange top to bottom" aria-label="Arrange top to bottom" disabled={!count} onClick={() => arrange('TB')}><ArrowDownUp className="h-4 w-4" /></button>
            <button type="button" className="fx-icon-btn" title="Clear the chart" aria-label="Clear the chart" disabled={!count} onClick={() => { stop(); dispatch({ type: 'commit', change: EMPTY }); setScenario(''); say('Chart cleared. Undo brings it back.'); }}><Trash2 className="h-4 w-4" /></button>
          </div>
          <div className="min-w-0 flex-1"><Player count={count} noun={count === 1 ? 'box' : 'boxes'} step={step} onStep={setStep} playing={playing} onPlaying={setPlaying} speed={speed} onSpeed={setSpeed} /></div>
        </div>
        <ChartView chart={chart} dispatch={dispatch} active={steps[step] ?? null} onSelect={onSelect} onAdd={addShape} fitKey={fitKey}>
          {ready && !count && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
              <p className="text-lg font-semibold">Start your flowchart</p>
              <p className="max-w-sm text-sm text-[var(--text-muted)]">Click a shape to add it, or begin with a ready-made scenario.</p>
              <button type="button" onClick={() => openScenario(FLOW_SCENARIOS[1])} className="fx-btn-primary pointer-events-auto">See an example</button>
            </div>
          )}
        </ChartView>
      </> : !shown.length ? (
        <EmptyState icon={ListOrdered} title={!log ? 'See who said what, and when' : sequence.messages.length ? 'No message matches' : 'No FIX messages found'} onExample={!log ? () => openScenario(FLOW_SCENARIOS[1]) : undefined}>
          {!log ? 'Choose a log to draw every message as an arrow between the two sides.' : sequence.messages.length ? 'Change the options under Show.' : 'The log needs lines with 8=FIX in them.'}
        </EmptyState>
      ) : <>
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1"><Player count={count} noun={count === 1 ? 'message' : 'messages'} step={step} onStep={setStep} playing={playing} onPlaying={setPlaying} speed={speed} onSpeed={setSpeed} /></div>
          <button type="button" onClick={editAsChart} title="Copy these messages to the flowchart, where you can change them" className="fx-btn-secondary"><PencilRuler className="h-4 w-4" /> Edit as flowchart</button>
        </div>
        {sequence.total > sequence.messages.length && <p className="text-xs text-warn">Only the first {sequence.messages.length.toLocaleString('en-US')} of {sequence.total.toLocaleString('en-US')} messages are drawn.</p>}
        <SequenceView ref={sheet} parties={shownParties} messages={shown} selected={message?.i} onSelect={setMessage} current={step} />
        {matching.length > 50 && <Pager page={page} pageCount={pageCount} total={matching.length} noun="messages" pageSize={pageSize} sizes={[50, 100, 200]} allowAll={false} onPage={(p) => { stop(); setPage(p); }} onPageSize={(n) => { stop(); setPage(1); setPageSize(n); }} />}
      </>}

      {naming !== null && (
        <Dialog title="Save as a template" icon={Save} size="sm" onClose={() => setNaming(null)}
          footer={<button type="submit" form="template-name" disabled={!naming.trim()} className="fx-btn-primary">Save</button>}>
          <form id="template-name" onSubmit={(e) => { e.preventDefault(); const name = naming.trim(); if (!name) return; saveTemplates({ ...templates, [name]: readChart(chart) }); setScenario(`user-${name}`); setNaming(null); say(`Saved "${name}".`); }}>
            <label className="block space-y-1 text-xs font-semibold">Name
              <input autoFocus value={naming} maxLength={60} onChange={(e) => setNaming(e.target.value)} className="fx-input w-full font-normal" />
            </label>
            {Object.hasOwn(templates, naming.trim()) && <p className="mt-2 text-xs text-warn">This replaces the template with the same name.</p>}
          </form>
        </Dialog>
      )}
    </Workspace>
  );
}

export default function FlowchartPage() {
  return <ReactFlowProvider><FlowPage /></ReactFlowProvider>;
}
