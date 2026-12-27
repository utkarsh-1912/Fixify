'use client';

import { useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import SearchBox from '@/components/SearchBox';
import { PaneSection } from '@/components/Workspace';
import { copyText } from '@/lib/copyText';
import { evaluateEditTelemetry, tagCoverage } from '@/lib/atdl';
import { getTagName, getValueMeaning } from '@/lib/fixParser';
import { PLAIN_TEXT } from '@/lib/plainText';

const SIGNS = { EQ: 'is', NE: 'is not', LT: 'is less than', GT: 'is more than', LE: 'is at most', GE: 'is at least' };
const JOINS = { AND: 'All of these', OR: 'Any of these', NOT: 'Not this' };

function Condition({ node }) {
  const icon = node.passed ? <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" role="img" aria-label="Met:" /> : <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bad" role="img" aria-label="Not met:" />;
  if (node.logicOperator) return <li><span className="flex gap-1.5">{icon}{JOINS[node.logicOperator] || node.logicOperator}</span><ul className="ml-2 mt-1 space-y-1 border-l border-[var(--border)] pl-3">{node.edits.map((e, i) => <Condition key={i} node={e} />)}</ul></li>;
  const text = node.operator === 'EX' ? 'is filled in' : node.operator === 'NX' ? 'is empty' : `${SIGNS[node.operator] || node.operator} ${node.val2 || 'empty'}`;
  return <li className="flex gap-1.5">{icon}<span className="min-w-0 break-words">{node.field || 'Always'} {node.field && text}{node.isSkipped ? ' (nothing entered yet)' : given(node.val1) ? ` (now ${node.val1})` : ''}</span></li>;
}
const given = (v) => v !== undefined && v !== null && v !== '';

function Coverage({ strategy, values, message }) {
  const { used, off, unknown } = tagCoverage(strategy, values, message);
  return [['Used by this strategy', used], ['Used, but switched off by the form', off], ['Not part of this strategy', unknown]].filter(([, tags]) => tags.length).map(([title, tags]) => (
    <div key={title} className="space-y-0.5 text-xs">
      <p className="font-medium">{title}</p>
      {tags.map((t, i) => <p key={i} className="break-all text-[var(--text-muted)]">{t.name || getTagName(t.tag)} ({t.tag}) = {t.value}</p>)}
    </div>
  ));
}

/** The FIX fields the form makes, the way back from a message, and what the strategy file says. */
export default function StrategyDetails({ strategy, values, wire, message, onMessage, onFill }) {
  const [separator, setSeparator] = useState('|');
  const [copied, setCopied] = useState(false);
  const [query, setQuery] = useState('');
  const text = wire.split('\u0001').join(separator);
  const fields = wire.split('\u0001').filter(Boolean).map((part) => [part.slice(0, part.indexOf('=')), part.slice(part.indexOf('=') + 1)]);
  const q = query.trim().toLowerCase();
  const copy = async () => {
    if (!(await copyText(text))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: `${strategy.name || 'strategy'}_fields.txt` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <>
      <PaneSection title="Fields to send" actions={
        <div className="flex items-center gap-1">
          <select aria-label="Separator" title="What stands between the fields" value={separator} onChange={(e) => setSeparator(e.target.value)} className="fx-input"><option value="|">| between fields</option><option value={'\u0001'}>SOH between fields</option></select>
          <button type="button" title="Copy" aria-label="Copy the fields" disabled={!wire} onClick={copy} className="fx-icon-btn">{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</button>
          <button type="button" title="Download" aria-label="Download the fields" disabled={!wire} onClick={download} className="fx-icon-btn"><Download aria-hidden="true" /></button>
        </div>}
      >
        {fields.length === 0 ? <p className="text-xs text-[var(--text-muted)]">Fill in the form to see them.</p> : (
          <table className="fx-table fx-table-compact"><thead><tr><th>Tag</th><th>Field</th><th>Value</th></tr></thead><tbody>
            {fields.map(([tag, value]) => <tr key={tag}><td className="font-semibold">{tag}</td><td>{strategy.parameters.find((p) => p.fixTag === tag)?.name || getTagName(tag)}</td><td className="break-all">{value}{getValueMeaning(tag, value) !== value && <span className="block text-[var(--text-muted)]">{getValueMeaning(tag, value)}</span>}</td></tr>)}
          </tbody></table>
        )}
        {wire && <p aria-label="The fields as text" className="break-all rounded-lg bg-[var(--background)] p-2 font-mono text-xs">{wire.split('\u0001').join('|')}</p>}
      </PaneSection>
      <PaneSection collapsible title="Fill the form from a message">
        <textarea {...PLAIN_TEXT} aria-label="FIX message" rows={3} value={message} onChange={(e) => onMessage(e.target.value)} placeholder="59=6|7610=0.35" className="fx-input w-full resize-y font-mono" />
        <button type="button" onClick={onFill} disabled={!message.trim()} className="fx-btn-secondary w-full">Fill the form</button>
        {message.trim() && <Coverage strategy={strategy} values={values} message={message} />}
      </PaneSection>
      <PaneSection collapsible title={`Rules (${strategy.validationRules.length})`}>
        {strategy.validationRules.length === 0 && <p className="text-xs text-[var(--text-muted)]">This strategy has no rules between fields.</p>}
        {strategy.validationRules.map((rule, i) => {
          const result = evaluateEditTelemetry(rule.edit, values);
          return <details key={i} className="text-xs"><summary className="cursor-pointer text-sm"><span className={result.passed ? '' : 'text-bad'}>{rule.errorMessage}</span> <span className="text-xs text-[var(--text-muted)]">{result.passed ? 'met' : 'not met'}</span></summary><ul className="mt-1.5 space-y-1"><Condition node={result} /></ul></details>;
        })}
      </PaneSection>
      <PaneSection collapsible title={`Parameters (${strategy.parameters.length})`}>
        <SearchBox label="Find a parameter" placeholder="Name, tag or type" value={query} onChange={setQuery} className="w-full" />
        <div className="overflow-x-auto"><table className="fx-table fx-table-compact"><thead><tr><th>Name</th><th>Tag</th><th>Type</th><th>Value</th></tr></thead><tbody>
          {strategy.parameters.filter((p) => !q || [p.name, p.fixTag, p.type].some((v) => String(v).toLowerCase().includes(q))).map((p) => <tr key={p.name} title={p.description || undefined}><td className="font-medium">{p.name}</td><td>{p.fixTag}</td><td>{p.type.replace('_t', '')}</td><td className="break-all">{p.constValue || String(values[p.name] ?? '')}</td></tr>)}
        </tbody></table></div>
      </PaneSection>
    </>
  );
}
