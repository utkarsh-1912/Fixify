'use client';

import { useState } from 'react';
import { FileCode2 } from 'lucide-react';
import Dialog from '@/components/Dialog';
import Tabs from '@/components/Tabs';
import { parseATDL } from '@/lib/atdl';
import { PLAIN_TEXT } from '@/lib/plainText';

/** The strategy file itself: edit the XML, or read what it defines. */
export default function XmlDialog({ doc, strategies, onApply, onClose }) {
  const [view, setView] = useState('xml');
  const [xml, setXml] = useState(doc.xml);
  const [errors, setErrors] = useState([]);
  const apply = () => {
    const result = parseATDL(xml);
    const problems = result.errors.length ? result.errors : result.strategies.length ? [] : ['No strategy found in this XML.'];
    setErrors(problems);
    if (!problems.length) onApply(xml);
  };
  return (
    <Dialog
      title={doc.name} subtitle={`${strategies.length} ${strategies.length === 1 ? 'strategy' : 'strategies'}`} icon={FileCode2} size="lg" dismissable={xml === doc.xml} onClose={onClose}
      actions={<Tabs label="View" value={view} onChange={setView} options={[{ id: 'xml', label: 'XML' }, { id: 'outline', label: 'Outline' }]} />}
      footer={view === 'xml' && <button type="button" onClick={apply} disabled={xml === doc.xml} className="fx-btn-primary">Apply changes</button>}
    >
      {errors.map((e) => <p key={e} role="alert" className="break-words text-sm text-bad">{e}</p>)}
      {view === 'xml' ? <textarea {...PLAIN_TEXT} aria-label="Strategy XML" value={xml} onChange={(e) => setXml(e.target.value)} className="fx-input h-[55vh] w-full resize-none font-mono text-xs" /> : strategies.map((s, i) => (
        <section key={i} aria-label={s.uiRep} className="space-y-2">
          <div><h3 className="text-sm font-semibold">{s.uiRep || s.name}</h3>{[s.description, s.regions && `Regions: ${s.regions}`, s.securityTypes && `Security types: ${s.securityTypes}`, s.subStrategies.length > 0 && `Sub-strategies: ${s.subStrategies.map((x) => x.uiRep || x.name).join(', ')}`].filter(Boolean).map((t) => <p key={t} className="text-xs text-[var(--text-muted)]">{t}</p>)}</div>
          <div className="overflow-x-auto"><table className="fx-table fx-table-compact"><thead><tr><th>Parameter</th><th>Tag</th><th>Type</th><th>Default</th><th>Allowed values</th></tr></thead><tbody>
            {s.parameters.map((p) => <tr key={p.name}><td className="font-medium">{p.name}{p.required && <span className="block text-xs font-normal text-[var(--text-muted)]">Required</span>}</td><td>{p.fixTag}</td><td>{p.type.replace('_t', '')}</td><td>{p.constValue ? `Always ${p.constValue}` : p.defaultValue}</td><td>{p.enumPairs.map((e) => `${e.uiRep || e.enumID} (${e.wireValue})`).join(', ') || [p.minValue && `from ${p.minValue}`, p.maxValue && `up to ${p.maxValue}`].filter(Boolean).join(' ')}{p.description && <span className="block text-xs text-[var(--text-muted)]">{p.description}</span>}</td></tr>)}
          </tbody></table></div>
        </section>
      ))}
    </Dialog>
  );
}
