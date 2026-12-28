'use client';

import { useEffect, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import { BookOpen, Check, Columns2, Copy, Cpu, CornerDownLeft, Eraser, Fullscreen, Maximize2, Minimize2, Pencil, Play, RotateCcw, Rows2, Terminal, Undo2 } from 'lucide-react';
import Dialog from '@/components/Dialog';
import Loader from '@/components/Loader';
import Markdown from '@/components/Markdown';
import Workspace, { PaneSection } from '@/components/Workspace';
import { defaultDescription, skeletons, templates } from '@/lib/codeTemplates';
import { copyText } from '@/lib/copyText';
import { useStoredState } from '@/lib/useStoredState';
import { PLAIN_TEXT } from '@/lib/plainText';

const LANGUAGES = { python: 'Python 3', cpp: 'C++ (GCC)', java: 'Java (OpenJDK)' };
const example = (lang) => ({ mode: 'default', code: templates[lang], stdin: '', description: defaultDescription });
const blank = (lang) => ({ mode: 'skeleton', code: skeletons[lang], stdin: '', description: '' });
const SLOTS = { parse: (text) => JSON.parse(text) || {}, format: JSON.stringify };
const NUMBER = { parse: (text) => Math.min(85, Math.max(15, Number(text) || 60)) };

let monaco = null; // the editor library, once it has arrived

/** The editor in the colours of the app's theme: its text colours, on the background of a card. Returns the name. */
function matchTheme() {
  const dark = /theme-(dark|midnight|matrix)/.test(document.body.className);
  const card = getComputedStyle(document.body).getPropertyValue('--card').trim();
  if (!monaco || !/^#[0-9a-f]{6}$/i.test(card)) return dark ? 'vs-dark' : 'light';
  const name = `fixify-${dark ? 'dark' : 'light'}-${card.slice(1)}`;
  monaco.editor.defineTheme(name, { base: dark ? 'vs-dark' : 'vs', inherit: true, rules: [], colors: { 'editor.background': card, 'editorGutter.background': card } });
  return name;
}

function useEditorTheme() {
  const [theme, setTheme] = useState('light');
  useEffect(() => {
    const read = () => setTheme(matchTheme());
    read();
    const observer = new MutationObserver(read);
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);
  return [theme, (library) => { monaco = library; setTheme(matchTheme()); }];
}

/** A titled part of the editor area. */
function Area({ icon: Icon, title, actions, className = '', style, children }) {
  return (
    <section aria-label={title} className={`flex min-h-0 min-w-0 flex-col ${className}`} style={style}>
      <div className="flex min-h-10 shrink-0 items-center justify-between gap-2 px-2.5 pt-1">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><Icon className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />{title}</h2>
        <div className="flex items-center gap-1">{actions}</div>
      </div>
      {children}
    </section>
  );
}

export default function CodePage() {
  const [lang, setLang] = useStoredState('fixify-coderunner-lang', 'python');
  const [slots, setSlots] = useStoredState('fixify-coderunner-perlang', {}, SLOTS); // each language keeps its own code, input and task
  const [beside, setBeside] = useStoredState('fixify-coderunner-beside', 'no');
  const [share, setShare] = useStoredState('fixify-coderunner-split', 62, NUMBER);
  const [result, setResult] = useState(null); // { text, status, good, time, memory }
  const [running, setRunning] = useState(false);
  const [undo, setUndo] = useState(null);
  const [large, setLarge] = useState('');
  const [focus, setFocus] = useState(false);
  const [editTask, setEditTask] = useState(false);
  const [copied, setCopied] = useState(false);
  const [theme, onLibrary] = useEditorTheme();
  const area = useRef(null);

  const current = LANGUAGES[lang] ? lang : 'python';
  const slot = { ...example(current), ...slots[current] };
  const edit = (patch) => setSlots((all) => ({ ...all, [current]: { ...example(current), ...all[current], mode: 'custom', ...patch } }));
  const replace = (next) => { setUndo({ lang: current, slot }); setSlots((all) => ({ ...all, [current]: next })); setResult(null); };
  const row = beside === 'yes';

  const run = async () => {
    setRunning(true);
    setResult(null);
    try {
      const res = await fetch('/coderunner/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ language: current, source: slot.code, stdin: slot.stdin }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `The code service answered with ${res.status}.`);
      const text = [data.stdout, data.stderr && `Errors:\n${data.stderr}`, data.compile_output && `Compiler:\n${data.compile_output}`].filter(Boolean).join('\n\n');
      const status = data.status?.description || 'Finished';
      setResult({ text: text || 'The program finished without printing anything.', status, good: !data.status || data.status.id === 3 || status === 'Accepted', time: data.time, memory: data.memory });
    } catch (e) {
      setResult({ text: e.message, status: 'Not run', good: false });
    } finally { setRunning(false); }
  };

  const resize = (e) => {
    e.preventDefault();
    const box = area.current.getBoundingClientRect();
    const move = (m) => setShare(Math.round(Math.min(85, Math.max(15, row ? ((m.clientX - box.left) / box.width) * 100 : ((m.clientY - box.top) / box.height) * 100))));
    const stop = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
  };
  const nudge = (e) => {
    const by = { ArrowUp: -5, ArrowLeft: -5, ArrowDown: 5, ArrowRight: 5 }[e.key];
    if (by) { e.preventDefault(); setShare((s) => Math.min(85, Math.max(15, s + by))); }
  };
  const copy = async () => { if (await copyText(result.text)) { setCopied(true); setTimeout(() => setCopied(false), 1500); } };

  // The editor comes from a public download site. Until it arrives, or if a network blocks it, a plain box holds the same code.
  const editor = (size) => <Editor loading={<textarea {...PLAIN_TEXT} aria-label="Code" value={slot.code} onChange={(e) => edit({ code: e.target.value })} className="h-full w-full resize-none bg-transparent px-10 py-0 font-mono leading-snug outline-none" style={{ fontSize: size }} />} height="100%" language={current} value={slot.code} onChange={(code) => edit({ code: code || '' })} theme={theme} beforeMount={onLibrary} options={{ fontSize: size, padding: { top: 4 }, renderLineHighlight: 'none', overviewRulerLanes: 0, overviewRulerBorder: false, hideCursorInOverviewRuler: true, minimap: { enabled: false }, lineNumbersMinChars: 3, automaticLayout: true, scrollBeyondLastLine: false, scrollbar: { verticalScrollbarSize: 8, horizontalScrollbarSize: 8 } }} />;
  const taskText = (height) => <textarea {...PLAIN_TEXT} aria-label="Task" value={slot.description} onChange={(e) => edit({ description: e.target.value })} placeholder="What should the program do?" className={`fx-input block w-full resize-y !p-2.5 ${height}`} />;
  const task = (height) => (editTask || !slot.description.trim() ? taskText(height) : <div className={`overflow-y-auto text-sm leading-relaxed [overflow-wrap:anywhere] text-[var(--text-muted)] ${height}`}><Markdown text={slot.description} /></div>);
  const input = (height) => <textarea {...PLAIN_TEXT} aria-label="Input" value={slot.stdin} onChange={(e) => edit({ stdin: e.target.value })} placeholder="What the program reads from standard input" className={`fx-input block w-full resize-y !p-2.5 font-mono ${height}`} />;
  const output = running ? <div role="status" className="flex items-center gap-2 text-[var(--text-muted)]"><Loader className="h-5 w-5" /> Running…</div>
    : result ? result.text : <span className="font-sans text-[var(--text-muted)]">Press Run to see what the program prints.</span>;
  const bigger = (what, name) => <button type="button" title="Show it larger" aria-label={`Show the ${name} larger`} onClick={() => setLarge(what)} className="fx-icon-btn"><Maximize2 aria-hidden="true" /></button>;

  return (
    <Workspace
      id="code" icon={Terminal} title="Code Sandbox" description="Write and run a small FIX program in Python, C++ or Java." className={`ws-tall ws-shared ${focus ? 'ws-focus' : ''}`} flush
      actions={<>
        <select aria-label="Language" value={current} onChange={(e) => { setLang(e.target.value); setResult(null); }} className="fx-input">{Object.entries(LANGUAGES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
        <button type="button" title={focus ? 'Leave full screen' : 'Full screen'} aria-label={focus ? 'Leave full screen' : 'Full screen'} onClick={() => setFocus(!focus)} className="fx-icon-btn">{focus ? <Minimize2 aria-hidden="true" /> : <Fullscreen aria-hidden="true" />}</button>
        <button type="button" onClick={run} disabled={running || !slot.code.trim()} title="Run" className="fx-btn-primary"><Play className="h-4 w-4" aria-hidden="true" /><span>{running ? 'Running…' : 'Run'}</span></button>
      </>}
      left={<>
        <PaneSection collapsible title="Task" actions={<span className="flex">{slot.description.trim() && <button type="button" title={editTask ? 'Done' : 'Edit the task'} aria-label={editTask ? 'Done editing the task' : 'Edit the task'} aria-pressed={editTask} onClick={() => setEditTask(!editTask)} className="fx-icon-btn">{editTask ? <Check aria-hidden="true" /> : <Pencil aria-hidden="true" />}</button>}{bigger('task', 'task')}</span>}>{task('h-40')}</PaneSection>
        <PaneSection collapsible title="Input" actions={bigger('input', 'input')}>{input('h-28')}</PaneSection>
      </>}
      leftTitle="Task and input" leftWidth={340}
    >
      <div ref={area} className={`flex min-h-0 flex-1 flex-col ${row ? 'lg:flex-row' : ''}`}>
        <Area icon={Terminal} title="Editor" actions={<>
        {undo?.lang === current && <button type="button" title="Undo: bring the previous code back" aria-label="Bring the previous code back" onClick={() => { setSlots((all) => ({ ...all, [current]: undo.slot })); setUndo(null); }} className="fx-icon-btn"><Undo2 aria-hidden="true" /></button>}
        <button type="button" title="Start again from the example" aria-label="Start again from the example" onClick={() => replace(example(current))} className="fx-icon-btn"><RotateCcw aria-hidden="true" /></button>
        <button type="button" title="Clear everything" aria-label="Clear everything" onClick={() => replace(blank(current))} className="fx-icon-btn"><Eraser aria-hidden="true" /></button>
          {bigger('editor', 'editor')}
        </>} className="h-96 shrink-0 lg:h-auto lg:basis-[var(--share)]" style={{ '--share': `${share}%` }}><div className="min-h-0 flex-1 overflow-hidden">{editor(13)}</div></Area>
        <div role="separator" tabIndex={0} aria-label="Resize the editor" aria-orientation={row ? 'vertical' : 'horizontal'} aria-valuenow={share} aria-valuemin={15} aria-valuemax={85} onPointerDown={resize} onKeyDown={nudge} className={`hidden shrink-0 touch-none bg-[var(--border)] hover:bg-[var(--primary)] focus-visible:bg-[var(--primary)] lg:block ${row ? 'w-1.5 cursor-col-resize' : 'h-1.5 cursor-row-resize'}`} />
        <Area
          icon={Cpu} title="Output" className="min-h-48 flex-1 border-t border-[var(--border)] lg:border-t-0"
          actions={<>{result && <span className={`mr-1 text-sm font-medium ${result.good ? 'text-ok' : 'text-bad'}`}>{result.status}</span>}{result && <button type="button" title={copied ? 'Copied' : 'Copy'} aria-label="Copy the output" onClick={copy} className="fx-icon-btn">{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</button>}
<button type="button" title={row ? 'Put the output below' : 'Put the output beside the editor'} aria-label={row ? 'Put the output below' : 'Put the output beside the editor'} onClick={() => setBeside(row ? 'no' : 'yes')} className="fx-icon-btn !hidden lg:!inline-flex">{row ? <Rows2 aria-hidden="true" /> : <Columns2 aria-hidden="true" />}</button>
{bigger('output', 'output')}</>}
        >
          <div className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words px-2.5 py-2 font-mono text-xs leading-relaxed">{output}</div>
          {result?.time && <p className="shrink-0 px-2.5 pb-2 text-xs text-[var(--text-muted)]">{result.time} s, {Number(result.memory || 0).toLocaleString('en-US')} KB of memory</p>}
        </Area>
      </div>
      {large && (
        <Dialog title={{ task: 'Task', input: 'Input', editor: 'Editor', output: 'Output' }[large]} icon={{ task: BookOpen, input: CornerDownLeft, editor: Terminal, output: Cpu }[large]} size="full" onClose={() => setLarge('')}>
          {large === 'editor' ? <div className="h-[70vh]">{editor(14)}</div> : large === 'task' ? task('h-[70vh]') : large === 'input' ? input('h-[70vh]') : <div className="whitespace-pre-wrap break-words font-mono text-sm">{output}</div>}
        </Dialog>
      )}
    </Workspace>
  );
}
