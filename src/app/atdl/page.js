'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileCode2, Plus, RotateCcw, Trash2, UserCog, X } from 'lucide-react';
import DropArea from '@/components/DropArea';
import { Field } from '@/components/Option';
import Panel from '@/components/Panel';
import SampleButton from '@/components/SampleButton';
import SourceBox from '@/components/SourceBox';
import Workspace, { EmptyState, PaneSection } from '@/components/Workspace';
import { buildFIX, checkStrategy, getEffectiveValues, getInitialValues, parseATDL, valuesFromMessage } from '@/lib/atdl';
import { SAMPLE_ATDL } from '@/lib/atdlSample';
import { readTextFile } from '@/lib/readTextFile';
import { useStoredState } from '@/lib/useStoredState';
import StrategyDetails from './StrategyDetails';
import StrategyPanel from './StrategyForm';
import XmlDialog from './XmlDialog';
import { PLAIN_TEXT } from '@/lib/plainText';

const words = (text) => String(text || '').split(/\s+/).filter(Boolean);
const NEW_FORM = { touched: {}, checked: false, sub: '' };
// A file: { id, name, xml, region, type, strategy: its place in the file, forms: { place: { values, touched, checked, sub } } }
const readDocs = { parse: (text) => { const docs = JSON.parse(text); return Array.isArray(docs) ? docs.filter((d) => typeof d?.xml === 'string') : []; }, format: JSON.stringify };

export default function AtdlPage() {
  const [docs, setDocs] = useStoredState('fixify-atdl-files', [], readDocs);
  const [openId, setOpenId] = useStoredState('fixify-atdl-open', '');
  const [adding, setAdding] = useState(false);
  const [mode, setMode] = useState('file');
  const [draft, setDraft] = useState('');
  const [errors, setErrors] = useState([]);
  const [message, setMessage] = useState('');
  const [showXml, setShowXml] = useState(false);

  const doc = docs.find((d) => d.id === openId) || docs[0];
  const parsed = useMemo(() => (doc ? parseATDL(doc.xml) : null), [doc?.xml]); // eslint-disable-line react-hooks/exhaustive-deps
  const strategies = useMemo(() => parsed?.strategies || [], [parsed]);
  const options = strategies.map((s, place) => ({ s, place })).filter(({ s }) => (!doc.region || words(s.regions).includes(doc.region)) && (!doc.type || words(s.securityTypes).includes(doc.type)));
  const place = options.some((o) => o.place === doc?.strategy) ? doc.strategy : options[0]?.place;
  const strategy = strategies[place];
  const form = { ...NEW_FORM, ...doc?.forms?.[place] };
  const entered = form.values;
  const values = useMemo(() => (strategy ? getEffectiveValues(strategy, entered || getInitialValues(strategy)) : {}), [strategy, entered]);
  const problems = strategy ? checkStrategy(strategy, values) : { fields: {}, rules: [] };
  const total = Object.keys(problems.fields).length + problems.rules.length;
  const shown = Object.fromEntries(Object.entries(problems.fields).filter(([name]) => form.checked || form.touched[name]));
  const wire = strategy ? buildFIX(strategy, values, '\u0001', form.sub) : '';

  const change = (changes) => setDocs((all) => all.map((d) => (d.id === doc.id ? { ...d, ...changes } : d)));
  const changeForm = (changes) => change({ forms: { ...doc.forms, [place]: { ...form, ...changes } } });
  const add = (xml, name) => {
    const result = parseATDL(xml);
    const found = result.errors.length ? result.errors : result.strategies.length ? [] : ['No strategy found in this file. FIXify reads FIXatdl 1.1 and 1.2.'];
    setErrors(found);
    if (found.length) return;
    const id = crypto.randomUUID();
    setDocs((all) => [...all, { id, name, xml, region: '', type: '', strategy: 0, forms: {} }]);
    setOpenId(id);
    setAdding(false);
    setDraft('');
    setMessage('');
  };
  const open = (id) => { setOpenId(id); setAdding(false); setErrors([]); setMessage(''); };
  const close = (id) => { setDocs((all) => all.filter((d) => d.id !== id)); setMessage(''); };
  const fill = () => {
    const { values: read, subStrategy } = valuesFromMessage(strategy, message);
    changeForm({ values: { ...values, ...read }, checked: true, sub: subStrategy ?? form.sub });
  };
  const choices = (key) => [...new Set(strategies.flatMap((s) => words(s[key])))].sort();
  const regions = choices('regions');
  const types = choices('securityTypes');

  return (
    <Workspace
      id="atdl" icon={UserCog} title="FIXatdl Order Forms" description="Open a broker's strategy file as the order form a trader would see, and get the FIX fields it sends."
      actions={doc && <>
        <button type="button" title="Put this form back to its defaults" aria-label="Reset the form" onClick={() => changeForm({ ...NEW_FORM, values: undefined })} className="fx-icon-btn"><RotateCcw aria-hidden="true" /></button>
        <button type="button" title="Close all files" aria-label="Close all files" onClick={() => { setDocs([]); setMessage(''); }} className="fx-icon-btn"><Trash2 aria-hidden="true" /></button>
      </>}
      left={<>
        {(!doc || adding) && (
          <SourceBox label="Strategy" mode={mode} onMode={setMode} actions={<><SampleButton onClick={() => add(SAMPLE_ATDL, 'Sample strategies')} />{doc && <button type="button" onClick={() => { setAdding(false); setErrors([]); }} className="fx-btn-secondary">Cancel</button>}</>}>
            {mode === 'file' ? <DropArea label="Strategy file" title="Drop a strategy here, or click to choose one" hint="FIXatdl 1.1 or 1.2 (.xml, .atdl)" extensions={['.xml', '.atdl']} onFiles={async ([file]) => add(await readTextFile(file), file.name)} /> : (
              <div className="space-y-2"><textarea {...PLAIN_TEXT} aria-label="Strategy XML" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Paste FIXatdl XML here…" className="fx-input h-40 w-full resize-y font-mono" /><button type="button" onClick={() => add(draft, 'Pasted strategies')} disabled={!draft.trim()} className="fx-btn-primary w-full">Show the form</button></div>
            )}
            {errors.map((e) => <p key={e} role="alert" className="mt-2 break-words text-sm text-bad">{e}</p>)}
          </SourceBox>
        )}
        {doc && (
          <PaneSection collapsible title="Files" actions={!adding && <button type="button" title="Open another file" aria-label="Open another file" onClick={() => setAdding(true)} className="fx-icon-btn"><Plus aria-hidden="true" /></button>}>
            {docs.map((d) => (
              <div key={d.id} className={`flex items-center rounded-lg pl-2.5 pr-1 ${d.id === doc.id ? 'bg-[var(--primary-faint)]' : 'hover:bg-[var(--card-hover)]'}`}>
                <button type="button" aria-pressed={d.id === doc.id} onClick={() => open(d.id)} className="min-w-0 flex-1 cursor-pointer truncate py-1.5 text-left text-sm font-medium" title={d.name}>{d.name}</button>
                {d.id === doc.id && <button type="button" title="Show the XML" aria-label={`Show the XML of ${d.name}`} onClick={() => setShowXml(true)} className="fx-icon-btn"><FileCode2 aria-hidden="true" /></button>}
                <button type="button" title={`Close ${d.name}`} aria-label={`Close ${d.name}`} onClick={() => close(d.id)} className="fx-icon-btn"><X aria-hidden="true" /></button>
              </div>
            ))}
          </PaneSection>
        )}
        {doc && (
          <PaneSection collapsible title="Strategy">
            {regions.length > 0 && <Field label="Region"><select value={doc.region} onChange={(e) => change({ region: e.target.value })} className="fx-input w-full"><option value="">All regions</option>{regions.map((r) => <option key={r}>{r}</option>)}</select></Field>}
            {types.length > 0 && <Field label="Security type"><select value={doc.type} onChange={(e) => change({ type: e.target.value })} className="fx-input w-full"><option value="">All types</option>{types.map((t) => <option key={t}>{t}</option>)}</select></Field>}
            {strategy ? <Field label="Name"><select value={place} onChange={(e) => change({ strategy: Number(e.target.value) })} className="fx-input w-full">{options.map(({ s, place: p }) => <option key={p} value={p}>{s.uiRep || s.name}</option>)}</select></Field> : <p className="text-sm text-[var(--text-muted)]">No strategy for this region and type.</p>}
            {strategy?.subStrategies.length > 0 && <Field label="Sub-strategy (847)"><select value={form.sub} onChange={(e) => changeForm({ sub: e.target.value })} className="fx-input w-full"><option value="">None</option>{strategy.subStrategies.map((s) => <option key={s.name} value={s.name}>{s.uiRep}</option>)}</select></Field>}
            {strategy?.description && <p className="text-sm text-[var(--text-muted)]">{strategy.description}</p>}
            <p className="text-xs text-[var(--text-muted)]">FIXatdl {parsed.version}</p>
            {parsed.warnings?.map((w) => <p key={w} className="text-xs text-warn">{w}</p>)}
          </PaneSection>
        )}
      </>}
      leftTitle="Strategy file"
      right={strategy && <StrategyDetails strategy={strategy} values={values} wire={wire} message={message} onMessage={setMessage} onFill={fill} />} rightTitle="FIX message"
    >
      {!strategy ? <EmptyState start icon={UserCog} title={doc ? 'Choose another region or type' : 'Open a strategy file'} onExample={doc ? undefined : () => add(SAMPLE_ATDL, 'Sample strategies')}>The order form appears here, with the FIX fields it sends next to it.</EmptyState> : (
        <Panel
          icon={UserCog} title={strategy.uiRep || strategy.name}
          actions={total === 0 ? <span role="status" className="flex items-center gap-1.5 text-sm text-ok"><CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Ready to send</span> : <><span role="status" className="flex items-center gap-1.5 text-sm text-[var(--text-muted)]"><AlertTriangle className="h-4 w-4" aria-hidden="true" /> {total} to fix</span>{!form.checked && <button type="button" onClick={() => changeForm({ values, checked: true })} className="fx-btn-secondary fx-btn-sm">Show what is missing</button>}</>}
        >
          {form.checked && problems.rules.length > 0 && <div role="alert" className="mb-4 space-y-1 text-sm text-bad">{problems.rules.map((r) => <p key={r}>{r}</p>)}</div>}
          <div key={`${doc.id} ${place}`} className="space-y-6">{strategy.groups.map((group, i) => <StrategyPanel key={i} group={group} values={values} errors={shown} onChange={(name, v) => changeForm({ values: { ...values, [name]: v }, touched: { ...form.touched, [name]: true } })} />)}</div>
        </Panel>
      )}
      {showXml && doc && <XmlDialog doc={doc} strategies={strategies} onClose={() => setShowXml(false)} onApply={(xml) => { change({ xml, strategy: 0, region: '', type: '', forms: {} }); setShowXml(false); }} />}
    </Workspace>
  );
}
