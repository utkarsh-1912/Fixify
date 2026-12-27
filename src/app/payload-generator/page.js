'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Clipboard, Download, Layers, Plus, RotateCcw, Route, ShieldAlert, ShieldCheck, Trash2, X } from 'lucide-react';
import MessageDetails from '@/components/MessageDetails';
import Overlay from '@/components/Overlay';
import Panel from '@/components/Panel';
import Tabs from '@/components/Tabs';
import Workspace, { PaneSection } from '@/components/Workspace';
import { byteLength, fixTimestamp, SOH } from '@/lib/fixWire';
import { VERSIONS, buildMessage, checkMessage, defaultValues, getSpec, listMessages, sampleValue } from '@/lib/messageEngine';
import { FAULTS, SCENARIOS, applyFault, buildScenario } from '@/lib/messageScenarios';

const EPOCH = new Date(0);
const START = { version: 'FIX.4.4', msgType: 'D', sender: 'CLIENT', target: 'SERVER', seqNum: 1, autoTime: true, manualTime: '' };
const ORDER = { id: 'fill', symbol: 'AAPL', side: '1', qty: '100', price: '150.25' };
const FORMATS = [{ id: 'soh', label: 'Fields' }, { id: 'pipe', label: 'Pipe (|)' }, { id: 'hex', label: 'Hex' }, { id: 'json', label: 'JSON' }];

const toPipe = (message) => message.split(SOH).join('|');
const toHex = (message) => [...new TextEncoder().encode(message)].map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
const toFields = (message) => message.split(SOH).filter(Boolean).map((part) => ({ tag: part.slice(0, part.indexOf('=')), val: part.slice(part.indexOf('=') + 1) }));
// A tag that repeats (in a group) becomes a list, so no entry is lost.
const toJson = (fields) => JSON.stringify(fields.reduce((out, { tag, val }) => ({ ...out, [tag]: tag in out ? [].concat(out[tag], val) : val }), {}), null, 2);

function Field({ label, children }) {
  return (
    <label className="block min-w-0 space-y-1.5">
      <span className="block truncate text-xs text-[var(--text-muted)]" title={label}>{label}</span>
      {children}
    </label>
  );
}

function ValueInput({ field, value, onChange, bad }) {
  const label = `${field.name} (${field.tag})`;
  const style = bad ? { borderColor: 'var(--bad)' } : undefined;
  if (field.values.length && !/^MULTIPLE/.test(field.type)) {
    const known = field.values.some((v) => v.value === value);
    return (
      <select aria-label={label} aria-invalid={bad || undefined} value={value} onChange={(e) => onChange(e.target.value)} className="fx-input w-full py-2" style={style}>
        <option value="">Not set</option>
        {!known && value !== '' && <option value={value}>{value}</option>}
        {field.values.map((v) => <option key={v.value} value={v.value}>{v.value} {v.label}</option>)}
      </select>
    );
  }
  return <input aria-label={label} aria-invalid={bad || undefined} value={value} onChange={(e) => onChange(e.target.value)} className="fx-input w-full" style={style} />;
}

export default function PayloadGeneratorPage() {
  const [view, setView] = useState('message');
  const [setup, setSetup] = useState(START);
  const [drafts, setDrafts] = useState({}); // edits per version and message type
  const [extra, setExtra] = useState([]);
  const [fault, setFault] = useState('');
  const [format, setFormat] = useState('soh');
  const [order, setOrder] = useState(ORDER);
  const [picked, setPicked] = useState(null);
  const [copied, setCopied] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);

  // The clock starts after the page loads, so the server and the browser first draw the same thing.
  const [clock, setClock] = useState(null);
  const [opened, setOpened] = useState(EPOCH);
  const { version, msgType, autoTime } = setup;
  useEffect(() => setOpened(new Date()), []);
  useEffect(() => {
    setClock(new Date());
    if (!autoTime) return undefined;
    const timer = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(timer);
  }, [autoTime]);
  const now = clock ?? EPOCH;

  const messages = useMemo(() => listMessages(version), [version]);
  const spec = useMemo(() => getSpec(version, msgType), [version, msgType]);
  const defaults = useMemo(() => defaultValues(version, msgType, opened), [version, msgType, opened]);
  const key = `${version} ${msgType}`;
  const draft = drafts[key] ?? defaults;
  const values = autoTime && '60' in draft.values ? { ...draft.values, 60: fixTimestamp(now) } : draft.values;

  const edit = (change) => setDrafts((all) => ({ ...all, [key]: { ...draft, ...change } }));
  const setValue = (tag, val) => edit({ values: { ...draft.values, [tag]: val } });
  const setRows = (counter, rows) => edit({ groups: { ...draft.groups, [counter]: rows } });
  const change = (part) => setSetup((s) => ({ ...s, ...part }));
  const changeVersion = (next) => {
    const type = getSpec(next, msgType) ? msgType : 'D';
    // Carry what was typed over to the fields the other version also has.
    if (type === msgType && drafts[key]) {
      const other = getSpec(next, type);
      const tags = new Set([...other.required, ...other.optional].map((f) => f.tag));
      const kept = Object.fromEntries(Object.entries(draft.values).filter(([tag]) => tags.has(tag)));
      const base = defaultValues(next, type, opened);
      setDrafts((all) => ({ ...all, [`${next} ${type}`]: { values: { ...base.values, ...kept }, groups: { ...base.groups, ...draft.groups } } }));
    }
    change({ version: next, msgType: type });
    setPicked(null);
  };
  const reset = () => {
    setSetup(START); setDrafts({}); setExtra([]); setFault(''); setFormat('soh'); setOrder(ORDER); setPicked(null); setCopied('');
  };

  const input = {
    version, msgType, values, groups: draft.groups, extra,
    header: { sender: setup.sender, target: setup.target, seqNum: setup.seqNum, sendingTime: autoTime ? fixTimestamp(now) : setup.manualTime },
  };
  const built = buildMessage(input);
  const problems = checkMessage(input);
  const badTags = new Set(problems.map((p) => p.tag));
  const broken = fault ? applyFault(built.soh, fault, version) : null;
  const message = broken?.message ?? built.soh;
  const fields = toFields(message);
  const output = { soh: message, pipe: toPipe(message), hex: toHex(message), json: toJson(fields) }[format];
  const beforeChecksum = message.slice(0, message.lastIndexOf('10='));
  const byteSum = new TextEncoder().encode(beforeChecksum).reduce((a, b) => a + b, 0);

  const scenario = useMemo(() => {
    if (view !== 'scenario') return { steps: [] };
    try {
      return { steps: buildScenario(order.id, { version, client: setup.sender, broker: setup.target, symbol: order.symbol, side: order.side, qty: order.qty, price: order.price, start: opened }) };
    } catch (err) {
      return { steps: [], error: err.message };
    }
  }, [view, order, version, setup.sender, setup.target, opened]);
  const step = picked === null ? null : scenario.steps[picked];
  const log = scenario.steps.map((s) => toPipe(s.message)).join('\n');
  const scenarioProblems = scenario.steps.flatMap((s) => s.problems.map((p) => `${s.label}: ${p.text}`));

  const copy = async (id, text) => {
    await navigator.clipboard.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(''), 2000);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([`${log}\n`], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `scenario-${order.id}.log`;
    link.click();
    URL.revokeObjectURL(url);
  };
  const copyButton = (id, text, label = 'Copy') => (
    <button type="button" onClick={() => copy(id, text)} className="fx-btn-primary">
      {copied === id ? <Check className="h-3.5 w-3.5" /> : <Clipboard className="h-3.5 w-3.5" />} {copied === id ? 'Copied' : label}
    </button>
  );

  const shown = [...spec.required, ...spec.optional.filter((f) => f.tag in draft.values)];
  const addable = spec.optional.filter((f) => !(f.tag in draft.values));

  const left = (
    <>
      <PaneSection title="Message">
        <Tabs label="What to generate" value={view} onChange={(v) => { setView(v); setPicked(null); }} options={[{ id: 'message', label: 'One message' }, { id: 'scenario', label: 'Scenario' }]} />
        <Field label="FIX version">
          <select value={version} onChange={(e) => changeVersion(e.target.value)} className="fx-input w-full py-2">
            {VERSIONS.map((v) => <option key={v} value={v}>{v.replace('FIX.', 'FIX ')}{v === 'FIX.5.0' ? ' (FIXT.1.1 session)' : ''}</option>)}
          </select>
        </Field>
        {view === 'message' ? (
          <Field label={`Message type (${messages.length} in this version)`}>
            <select value={msgType} onChange={(e) => change({ msgType: e.target.value })} className="fx-input w-full py-2">
              {[true, false].map((session) => (
                <optgroup key={String(session)} label={session ? 'Session' : 'Orders and other messages'}>
                  {messages.filter((m) => m.session === session).map((m) => <option key={m.msgType} value={m.msgType}>{m.name} (35={m.msgType})</option>)}
                </optgroup>
              ))}
            </select>
          </Field>
        ) : (
          <Field label="Scenario">
            <select value={order.id} onChange={(e) => { setOrder((o) => ({ ...o, id: e.target.value })); setPicked(null); }} className="fx-input w-full py-2">
              {SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </Field>
        )}
      </PaneSection>

      <PaneSection title="Session">
        <div className="grid grid-cols-2 gap-3">
          <Field label="SenderCompID (49)"><input value={setup.sender} onChange={(e) => change({ sender: e.target.value })} className="fx-input w-full" /></Field>
          <Field label="TargetCompID (56)"><input value={setup.target} onChange={(e) => change({ target: e.target.value })} className="fx-input w-full" /></Field>
          {view === 'message' && (
            <>
              <Field label="MsgSeqNum (34)"><input type="number" min="1" value={setup.seqNum} onChange={(e) => change({ seqNum: Math.max(1, parseInt(e.target.value, 10) || 1) })} className="fx-input w-full" /></Field>
              <label className="flex items-end gap-2 pb-2 text-xs text-[var(--foreground)]">
                <input type="checkbox" checked={autoTime} onChange={(e) => change({ autoTime: e.target.checked, manualTime: setup.manualTime || fixTimestamp(now) })} /> Use current time
              </label>
            </>
          )}
        </div>
        {view === 'message' && !autoTime && <Field label="SendingTime (52)"><input value={setup.manualTime} onChange={(e) => change({ manualTime: e.target.value })} className="fx-input w-full" /></Field>}
      </PaneSection>

      {view === 'scenario' && order.id !== 'session' && (
        <PaneSection title="Order">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Symbol"><input value={order.symbol} onChange={(e) => setOrder({ ...order, symbol: e.target.value })} className="fx-input w-full" /></Field>
            <Field label="Side">
              <select value={order.side} onChange={(e) => setOrder({ ...order, side: e.target.value })} className="fx-input w-full py-2">
                <option value="1">Buy</option><option value="2">Sell</option><option value="5">Sell short</option>
              </select>
            </Field>
            <Field label="Quantity"><input inputMode="numeric" value={order.qty} onChange={(e) => setOrder({ ...order, qty: e.target.value })} className="fx-input w-full" /></Field>
            <Field label="Price"><input inputMode="decimal" value={order.price} onChange={(e) => setOrder({ ...order, price: e.target.value })} className="fx-input w-full" /></Field>
          </div>
        </PaneSection>
      )}

      {view === 'message' && (
        <>
          <PaneSection title="Fields">
            {shown.length === 0 && spec.groups.length === 0 && <p className="text-xs text-[var(--text-muted)]">This message needs no fields of its own.</p>}
            <div className="grid grid-cols-2 gap-3">
              {shown.map((f) => {
                const optional = !spec.required.includes(f);
                return (
                  <div key={f.tag} className="min-w-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs text-[var(--text-muted)]" title={`${f.name} (${f.tag})`}>{f.name} ({f.tag})</span>
                      {optional && (
                        <button type="button" aria-label={`Remove ${f.name}`} onClick={() => { const { [f.tag]: _removed, ...rest } = draft.values; edit({ values: rest }); }} className="text-[var(--text-muted)] hover:text-bad"><X className="h-3.5 w-3.5" /></button>
                      )}
                    </div>
                    {f.tag === '60' && autoTime
                      ? <p className="fx-input w-full truncate text-[var(--text-muted)]">Current time</p>
                      : <ValueInput field={f} value={draft.values[f.tag] ?? ''} bad={badTags.has(f.tag)} onChange={(v) => setValue(f.tag, v)} />}
                  </div>
                );
              })}
            </div>
            {addable.length > 0 && (
              <select aria-label="Add an optional field" value="" onChange={(e) => setValue(e.target.value, sampleValue(version, e.target.value, now))} className="fx-input w-full py-2">
                <option value="">Add an optional field ({addable.length} more)</option>
                {addable.map((f) => <option key={f.tag} value={f.tag}>{f.name} ({f.tag})</option>)}
              </select>
            )}
          </PaneSection>

          {spec.groups.map((g) => {
            const rows = draft.groups[g.counter] ?? [];
            return (
              <PaneSection key={g.counter} title={`${g.name} (${g.counter})`} actions={<button type="button" onClick={() => setRows(g.counter, [...rows, rows.at(-1) ?? defaults.groups[g.counter][0]])} className="fx-btn-secondary"><Plus className="h-3.5 w-3.5" /> Add entry</button>}>
                {rows.map((row, i) => (
                  <div key={i} className="space-y-2 rounded-lg border border-[var(--border)] p-3">
                    <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                      Entry {i + 1}
                      <button type="button" aria-label={`Remove entry ${i + 1}`} onClick={() => setRows(g.counter, rows.filter((_, n) => n !== i))} className="hover:text-bad"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      {g.fields.map((f) => (
                        <Field key={f.tag} label={`${f.name} (${f.tag})`}>
                          <ValueInput field={f} value={row[f.tag] ?? ''} onChange={(v) => setRows(g.counter, rows.map((r, n) => (n === i ? { ...r, [f.tag]: v } : r)))} />
                        </Field>
                      ))}
                    </div>
                  </div>
                ))}
              </PaneSection>
            );
          })}

          <PaneSection title="Extra fields" actions={<button type="button" onClick={() => setExtra([...extra, { id: Date.now() + extra.length, tag: '', val: '' }])} className="fx-btn-secondary"><Plus className="h-3.5 w-3.5" /> Add field</button>}>
            {extra.length === 0 && <p className="text-xs text-[var(--text-muted)]">For your own tags, such as 5000 to 9999.</p>}
            {extra.map((f) => (
              <div key={f.id} className="flex items-center gap-2">
                <input aria-label="Tag number" placeholder="Tag" value={f.tag} onChange={(e) => setExtra(extra.map((x) => (x.id === f.id ? { ...x, tag: e.target.value } : x)))} className="fx-input w-20" />
                <input aria-label="Value" placeholder="Value" value={f.val} onChange={(e) => setExtra(extra.map((x) => (x.id === f.id ? { ...x, val: e.target.value } : x)))} className="fx-input min-w-0 flex-1" />
                <button type="button" aria-label="Remove field" onClick={() => setExtra(extra.filter((x) => x.id !== f.id))} className="p-1.5 text-[var(--text-muted)] hover:text-bad"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
          </PaneSection>
        </>
      )}
    </>
  );

  const list = (items) => <ul className="space-y-2">{items.map((text, i) => <li key={i} className="flex gap-2 text-xs text-[var(--foreground)]"><ShieldAlert className="h-4 w-4 shrink-0 text-bad" /> {text}</li>)}</ul>;
  const passed = (text) => <p className="flex gap-2 text-xs text-[var(--foreground)]"><ShieldCheck className="h-4 w-4 shrink-0 text-ok" /> {text}</p>;

  const right = step ? <MessageDetails text={toPipe(step.message)} delimiter="|" /> : view === 'scenario' ? (
    <PaneSection title="Fields and values">
      {scenario.error ? list([scenario.error]) : scenarioProblems.length ? list(scenarioProblems) : passed(`All ${scenario.steps.length} messages pass the checks.`)}
      <p className="text-xs text-[var(--text-muted)]">Click a message to see its fields.</p>
    </PaneSection>
  ) : (
    <>
      <PaneSection title="Fields and values">
        {problems.length ? list(problems.map((p) => p.text)) : passed('Required fields, values and formats are all correct.')}
        {spec.missingGroups && <p className="text-xs text-[var(--text-muted)]">This message also uses repeating groups that the built-in dictionary does not describe. Add them under Extra fields if your counterparty needs them.</p>}
      </PaneSection>
      <PaneSection title="Deliberate error">
        <select aria-label="Kind of error" value={fault} onChange={(e) => setFault(e.target.value)} className="fx-input w-full py-2">
          <option value="">None</option>
          {FAULTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
        {fault && (
          <p className="text-xs text-[var(--text-muted)]">
            {broken ? `Changed: tag ${broken.tag}. What should happen: ${FAULTS.find((f) => f.id === fault).expect}` : 'This message has no field that can be broken this way.'}
          </p>
        )}
      </PaneSection>
      <PaneSection title="Length and checksum">
        <dl className="space-y-2 text-xs">
          {[
            ['BodyLength (9)', fields.find((f) => f.tag === '9')?.val],
            ['Bytes counted', byteLength(beforeChecksum.slice(beforeChecksum.indexOf(`${SOH}35=`) + 1))],
            ['CheckSum (10)', fields.at(-1)?.val],
            ['Byte sum', `${byteSum} mod 256 = ${byteSum % 256}`],
          ].map(([name, value]) => <div key={name} className="flex justify-between gap-3"><dt className="text-[var(--text-muted)]">{name}</dt><dd className="font-mono text-[var(--foreground)]">{value}</dd></div>)}
        </dl>
      </PaneSection>
    </>
  );

  return (
    <Workspace
      id="generator" icon={Layers} title="FIX Message Generator"
      description="Build any FIX message, a whole order conversation, or a deliberately broken message for testing."
      onInfo={() => setHelpOpen(true)}
      actions={<button type="button" onClick={reset} className="fx-btn-secondary"><RotateCcw className="h-3.5 w-3.5" /> Reset</button>}
      left={left} leftTitle="Message" leftWidth={380}
      right={right} rightTitle={step ? step.label : 'Checks'} rightWidth={340} onCloseRight={step ? () => setPicked(null) : undefined}
    >
      {view === 'message' ? (<>
        <Panel
          title={`${spec.name} (35=${msgType})`}
          actions={<><Tabs label="Output format" options={FORMATS} value={format} onChange={setFormat} />{copyButton('message', output)}</>}
        >
          {format === 'soh' ? (
            <div data-testid="output" className="flex flex-wrap gap-1.5 font-mono text-xs">
              {fields.map((f, i) => (
                <span key={i} className={`break-all rounded border px-1.5 py-0.5 ${broken?.tag === f.tag ? 'border-bad/50 bg-bad/10' : 'border-[var(--border)]'}`}>
                  <span className="font-semibold text-[var(--primary)]">{f.tag}=</span>{f.val}
                </span>
              ))}
            </div>
          ) : <pre data-testid="output" className="whitespace-pre-wrap break-all font-mono text-xs leading-relaxed text-[var(--foreground)]">{output}</pre>}
        </Panel>
        <Panel flush title="What each field means"><MessageDetails text={toPipe(message)} delimiter="|" raw={false} /></Panel>
      </>) : (
        <Panel
          flush icon={Route} title={SCENARIOS.find((s) => s.id === order.id).label}
          actions={<><button type="button" disabled={!log} onClick={download} className="fx-btn-secondary"><Download className="h-3.5 w-3.5" /> Download log</button>{copyButton('scenario', log, 'Copy all')}</>}
        >
          <div className="overflow-x-auto">
            <table className="fx-table">
              <thead><tr><th>#</th><th>From</th><th>Step</th><th>Type</th><th>Message</th></tr></thead>
              <tbody>
                {scenario.steps.map((s, i) => (
                  <tr key={i} aria-selected={picked === i} onClick={() => setPicked(i)} className={`cursor-pointer ${picked === i ? 'bg-[var(--card-hover)]' : ''}`}>
                    <td>{i + 1}</td>
                    <td>{s.from === 'client' ? setup.sender : setup.target}</td>
                    <td className="whitespace-nowrap"><button type="button" className="font-semibold text-[var(--foreground)]">{s.label}</button></td>
                    <td>{s.msgType}</td>
                    <td className="max-w-md truncate">{toPipe(s.message)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {scenario.error && <p className="p-5 text-sm text-[var(--text-muted)]">{scenario.error}</p>}
        </Panel>
      )}

      {helpOpen && (
        <Overlay onClose={() => setHelpOpen(false)} className="bg-black/60 backdrop-blur-sm">
          <div className="fixed left-1/2 top-1/2 z-50 max-h-[80vh] w-full max-w-lg -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--card)] p-6 text-sm text-[var(--text-muted)]">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-[var(--foreground)]">How to use the generator</h3>
              <button type="button" onClick={() => setHelpOpen(false)} className="fx-btn-secondary">Close</button>
            </div>
            <p><strong>One message:</strong> pick a version and a message type. Required fields are filled in with sample values; add optional and extra fields as you need them. Body length and checksum update as you type.</p>
            <p><strong>Scenario:</strong> a whole conversation between the two sides, such as an order that is accepted, partly filled and filled. Download it as a log to try in the other tools.</p>
            <p><strong>Deliberate error:</strong> breaks one thing in the message, to test how the receiving system reacts.</p>
          </div>
        </Overlay>
      )}
    </Workspace>
  );
}
