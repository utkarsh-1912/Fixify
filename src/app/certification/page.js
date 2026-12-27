'use client';

import { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, CircleAlert, CircleCheck, CircleDashed, Download, FileDown, Pencil, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import Chips from '@/components/Chips';
import Dialog from '@/components/Dialog';
import Facts from '@/components/Facts';
import LogSource from '@/components/LogSource';
import MessageDetails from '@/components/MessageDetails';
import { Field } from '@/components/Option';
import Panel from '@/components/Panel';
import Stats from '@/components/Stats';
import Workspace, { EmptyState, PaneSection } from '@/components/Workspace';
import { EMPTY_PLAN, cleanPlan, parseRule, readCertificationLog, readableName, reportCsv, resultName, runPlan, sampleCertificationLog } from '@/lib/certification';
import { toWire } from '@/lib/fixFileDiff';
import { loadRemembered, useRememberLog } from '@/lib/rememberedLog';
import { useStoredState } from '@/lib/useStoredState';

const SAMPLE = sampleCertificationLog();
const PLAN = { parse: (text) => cleanPlan(JSON.parse(text)), format: JSON.stringify };
const ICONS = { pass: [CircleCheck, 'text-ok'], fail: [CircleAlert, 'text-bad'], missing: [CircleDashed, 'text-[var(--text-muted)]'] };
const count = (n) => n.toLocaleString('en-US');

function save(text, name, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Result({ status }) {
  const [Icon, tone] = ICONS[status];
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap font-medium ${tone}`}><Icon className="h-4 w-4" aria-hidden="true" /> {resultName(status)}</span>;
}

/** Adds or changes a test of the user's own. */
function TestForm({ test, onSave, onClose }) {
  const [draft, setDraft] = useState({ label: '', send: '', expect: '', ...test });
  const [error, setError] = useState('');
  const bind = (key) => ({ value: draft[key], maxLength: 200, onChange: (e) => { setError(''); setDraft({ ...draft, [key]: e.target.value }); }, className: `fx-input w-full ${key === 'label' ? '' : 'font-mono'}` });
  const submit = (e) => {
    e.preventDefault();
    try {
      if (!draft.label.trim()) throw new Error('Give the test a name.');
      parseRule(draft.send);
      if (draft.expect.trim()) parseRule(draft.expect);
    } catch (problem) {
      setError(problem.message);
      return;
    }
    onSave({ id: test.id ?? `own-${Date.now()}`, label: draft.label.trim(), send: draft.send.trim(), expect: draft.expect.trim() });
  };
  return (
    <Dialog title={test.id ? 'Edit test' : 'Add a test'} onClose={onClose}
      footer={<><button type="button" onClick={onClose} className="fx-btn-secondary">Cancel</button><button type="submit" form="own-test" className="fx-btn-primary">{test.id ? 'Save' : 'Add test'}</button></>}
    >
      <form id="own-test" onSubmit={submit} className="space-y-3">
        <Field label="Name"><input autoFocus placeholder="Iceberg order is accepted" {...bind('label')} /></Field>
        <Field label="Message sent" hint="Tags and values, all of which must match. Commas give a choice, * is any value."><input placeholder="35=D 111=*" {...bind('send')} /></Field>
        <Field label="Expected answer" hint="Leave empty if sending it is enough. Write or between two answers."><input placeholder="35=8 39=0,1 or 35=8 150=0" {...bind('expect')} /></Field>
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}
      </form>
    </Dialog>
  );
}

function TestDetails({ row, onEdit, onDelete }) {
  return (
    <>
      <section aria-label="Test" className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 break-words text-base font-semibold leading-snug">{row.label}</p>
          {row.own && <span className="flex shrink-0">
            <button type="button" onClick={onEdit} className="fx-icon-btn" title="Edit test" aria-label="Edit test"><Pencil aria-hidden="true" /></button>
            <button type="button" onClick={onDelete} className="fx-icon-btn" title="Delete test" aria-label="Delete test"><Trash2 aria-hidden="true" /></button>
          </span>}
        </div>
        <Result status={row.status} />
        {row.note && <p className="break-words text-sm">{row.note}</p>}
        {row.send && <Facts rows={[['Sent', <code key="s" className="font-mono">{row.send}</code>], ['Expected', row.expect && <code key="e" className="font-mono">{row.expect}</code>]]} />}
      </section>
      {[[row.check ? 'Message' : 'Message sent', row.request], [row.status === 'pass' ? 'Answer' : 'Last answer', row.reply]].filter(([, m]) => m).map(([title, m]) => (
        <PaneSection key={title} title={`${title}, line ${count(m.lineNumber)}`} collapsible>
          <p className="text-sm">{readableName(m)}, {m.tags[49]} to {m.tags[56]}</p>
          <MessageDetails text={toWire(m)} delimiter={'\x01'} />
        </PaneSection>
      ))}
    </>
  );
}

export default function CertificationPage() {
  const [plan, setPlan] = useStoredState('fixify-certification-plan', EMPTY_PLAN, PLAN);
  const [log, setLog] = useState(null);
  const [restored, setRestored] = useState(false);
  const [read, setRead] = useState(null);
  const [filter, setFilter] = useState('all');
  const [selected, setSelected] = useState(null); // the id of a test
  const [editing, setEditing] = useState(null); // a test, or {} for a new one
  const [notice, setNotice] = useState('');
  useRememberLog('certification', log, restored);
  useEffect(() => {
    let active = true;
    loadRemembered('certification').then((kept) => {
      if (!active) return;
      if (kept) setLog((current) => current || kept);
      setRestored(true);
    });
    return () => { active = false; };
  }, []);
  // Reading a large log takes a moment, so the page first shows that it is busy.
  useEffect(() => {
    if (!log) return undefined;
    const timer = setTimeout(() => setRead(readCertificationLog(log.text)), 30);
    return () => clearTimeout(timer);
  }, [log]);

  const outcome = useMemo(() => (read?.total ? runPlan(plan, read) : null), [plan, read]);
  const load = (text, name) => { setRead(null); setSelected(null); setFilter('all'); setLog({ text, name }); };
  const importPlan = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      setPlan(cleanPlan(JSON.parse(await file.text())));
      setNotice('');
      setSelected(null);
    } catch (error) {
      setNotice(error instanceof SyntaxError ? 'This file is not a certification plan.' : error.message);
    }
  };
  const saveTest = (test) => {
    setPlan((p) => ({ ...p, custom: p.custom.some((t) => t.id === test.id) ? p.custom.map((t) => (t.id === test.id ? test : t)) : [...p.custom, test] }));
    setEditing(null);
  };

  const rows = outcome?.rows ?? [];
  const FILTERS = [
    ['all', 'All', () => true],
    ['required', 'Required', (r) => r.required],
    ['fail', 'Failed', (r) => r.required && r.status === 'fail'],
    ['missing', 'Not seen', (r) => r.required && r.status === 'missing'],
    ['pass', 'Passed', (r) => r.required && r.status === 'pass'],
  ];
  const shown = rows.filter(FILTERS.find(([id]) => id === filter)[2]);
  const row = rows.find((r) => r.id === selected);
  const show = (id) => { setFilter(id); setSelected(null); };
  const fileName = (plan.name || 'certification').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'certification';

  return (
    <Workspace
      id="certification"
      icon={BadgeCheck}
      title="Certification Checklist"
      description="Check a log against a broker's certification tests, and see what is still to do."
      actions={log && <>
        <button type="button" title="Export the report as CSV" disabled={!outcome} onClick={() => save(reportCsv(outcome), `${fileName}-report.csv`, 'text/csv')} className="fx-btn-primary"><Download className="h-4 w-4" /> Export</button>
        <button type="button" title="Reset" onClick={() => { setLog(null); setRead(null); setSelected(null); }} className="fx-btn-secondary"><RotateCcw className="h-4 w-4" /> Reset</button>
      </>}
      left={<>
        <LogSource log={log} busy={Boolean(log && !read)} detail={read ? `${count(read.total)} message${read.total === 1 ? '' : 's'}` : ''} onLoad={load} sample={SAMPLE} action="Check log" placeholder="Paste the FIX log of your test session, one message per line…" />
        <PaneSection title="Test plan" actions={<span className="flex">
          <label className="fx-icon-btn cursor-pointer" title="Import a plan"><Upload aria-hidden="true" /><input type="file" accept=".json" aria-label="Import a plan" onChange={importPlan} className="sr-only" /></label>
          <button type="button" onClick={() => save(JSON.stringify(plan, null, 2), `${fileName}-plan.json`, 'application/json')} className="fx-icon-btn" title="Export this plan" aria-label="Export this plan"><FileDown aria-hidden="true" /></button>
        </span>}>
          <Field label="Broker or venue"><input value={plan.name} maxLength={200} placeholder="Name" onChange={(e) => setPlan({ ...plan, name: e.target.value })} className="fx-input w-full" /></Field>
          <button type="button" onClick={() => setEditing({})} className="fx-btn-secondary w-full"><Plus className="h-4 w-4" aria-hidden="true" /> Add a test</button>
          {plan.custom.length > 0 && <p className="text-xs text-[var(--text-muted)]">{plan.custom.length} of your own {plan.custom.length === 1 ? 'test' : 'tests'} in this plan.</p>}
          {notice && <p role="alert" className="text-sm text-bad">{notice}</p>}
        </PaneSection>
      </>}
      right={row && <TestDetails key={row.id} row={row} onEdit={() => setEditing(row)} onDelete={() => { setPlan((p) => ({ ...p, custom: p.custom.filter((t) => t.id !== row.id) })); setSelected(null); }} />}
      rightTitle="Test"
      onCloseRight={() => setSelected(null)}
    >
      {!log && <EmptyState start icon={BadgeCheck} title="Load the log of a test session" onExample={() => load(SAMPLE, 'Sample log')}>Each test is ticked off when the log holds the message and the expected answer. You choose which tests your broker requires, and can add your own.</EmptyState>}
      {log && !read && <EmptyState busy title="Checking the log…" />}
      {read && !read.total && <EmptyState icon={BadgeCheck} title="No FIX messages in this log">Load a log with one FIX message per line.</EmptyState>}
      {outcome && <>
        <Stats items={[
          { label: 'Required tests passed', value: `${outcome.passed} of ${outcome.required}`, onClick: () => show('pass'), active: filter === 'pass' },
          { label: 'Failed', value: outcome.failed, tone: outcome.failed ? 'bad' : undefined, onClick: () => show('fail'), active: filter === 'fail' },
          { label: 'Not seen yet', value: outcome.missing, onClick: () => show('missing'), active: filter === 'missing' },
        ]} />
        <Panel flush title={plan.name ? `Tests for ${plan.name}` : 'Tests'}>
          <div className="px-2.5 pb-2.5 pt-1"><Chips label="Which tests" value={filter} onChange={show} options={FILTERS.map(([id, label, test]) => ({ id, label, count: rows.filter(test).length }))} /></div>
          <div className="overflow-x-auto">
            <table className="fx-table">
              <thead><tr><th>Required</th><th>Test</th><th>Result</th><th className="max-sm:hidden">What happened</th><th className="!text-right max-sm:hidden">Line</th></tr></thead>
              {[...new Set(shown.map((r) => r.group))].map((group) => (
                <tbody key={group}>
                  <tr><th colSpan={5} scope="rowgroup" className="!bg-[var(--background)] !text-[var(--foreground)]">{group}</th></tr>
                  {shown.filter((r) => r.group === group).map((r) => (
                    <tr key={r.id} data-test={r.id} onClick={() => setSelected(r.id)} className={`cursor-pointer ${selected === r.id ? 'bg-[var(--primary-faint)]' : ''}`}>
                      <td onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`${r.label} is required`} checked={r.required} onChange={(e) => setPlan((p) => ({ ...p, required: { ...p.required, [r.id]: e.target.checked } }))} /></td>
                      <td><button type="button" aria-pressed={selected === r.id} className={`cursor-pointer text-left ${r.required ? 'font-medium text-[var(--foreground)]' : ''}`}>{r.label}</button></td>
                      <td className={r.required ? '' : 'opacity-60'}><Result status={r.status} /></td>
                      <td className="max-sm:hidden"><span className="block max-w-96 truncate" title={r.note}>{r.note}</span></td>
                      <td className="text-right tabular-nums max-sm:hidden">{r.request && count(r.request.lineNumber)}</td>
                    </tr>
                  ))}
                </tbody>
              ))}
              {shown.length === 0 && <tbody><tr><td colSpan={5} className="py-6 text-center text-[var(--text-muted)]">{filter === 'fail' ? 'No required test failed.' : 'No test to show.'}</td></tr></tbody>}
            </table>
          </div>
        </Panel>
      </>}
      {editing && <TestForm test={editing} onSave={saveTest} onClose={() => setEditing(null)} />}
    </Workspace>
  );
}
