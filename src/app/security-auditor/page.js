'use client';

import { loadRemembered, useRememberLog } from '@/lib/rememberedLog';
import { copyText } from '@/lib/copyText';
import { useEffect, useMemo, useState } from 'react';
import { Check, ClipboardCopy, Copy, Download, RotateCcw, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import LogSource from '@/components/LogSource';
import MessageDetails from '@/components/MessageDetails';
import Panel from '@/components/Panel';
import RowPager from '@/components/RowPager';
import Workspace, { EmptyState, PaneSection } from '@/components/Workspace';
import { AUDIT_RULES, DEMO_LOGS, REMEDIATION_SETTINGS, getGradeInfo, runAuditEngine } from '@/lib/securityAudit';
import { isWorkspaceSharingEnabled, loadWorkspaceSession, setWorkspaceSession } from '@/lib/workspaceSession';

/** Worst first. The darker the shade, the more it costs. */
const SEVERITIES = [
  { id: 'Critical', shade: 'var(--shade-1)', cost: 25 },
  { id: 'High', shade: 'var(--shade-2)', cost: 15 },
  { id: 'Medium', shade: 'var(--shade-3)', cost: 8 },
  { id: 'Low', shade: 'var(--shade-4)', cost: 3 },
];
const rank = (severity) => SEVERITIES.findIndex((s) => s.id === severity);
const count = (n) => n.toLocaleString('en-US');
const plural = (n, word) => `${count(n)} ${word}${n === 1 ? '' : 's'}`;
const BINS = 80;

function Severity({ id }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-xs font-medium">
      <span className="flex items-end gap-0.5" aria-hidden="true">
        {[3, 2, 1, 0].map((level, i) => <span key={level} className="w-1 rounded-full" style={{ height: `${0.35 + i * 0.17}rem`, background: rank(id) <= level ? 'var(--primary)' : 'var(--shade-5)' }} />)}
      </span>
      {id}
    </span>
  );
}

function Score({ score, grade }) {
  const length = 2 * Math.PI * 78;
  return (
    <svg viewBox="0 0 200 200" className="h-44 w-44 shrink-0" role="img" aria-label={`Grade ${grade}, ${score} out of 100`}>
      <circle cx="100" cy="100" r="78" fill="none" stroke="var(--shade-5)" strokeWidth="16" />
      <circle cx="100" cy="100" r="78" fill="none" stroke="var(--primary)" strokeWidth="16" strokeLinecap="round" strokeDasharray={`${(length * score) / 100} ${length}`} transform="rotate(-90 100 100)" />
      <text x="100" y="112" textAnchor="middle" fontSize="60" fontWeight="500" fill="var(--foreground)">{grade}</text>
      <text x="100" y="138" textAnchor="middle" fontSize="15" fill="var(--text-muted)">{score} of 100</text>
    </svg>
  );
}

/** The whole log as one strip, so clusters of problems stand out. Each bar is the worst finding in its part. */
function LogStrip({ messages, onSelect }) {
  const bins = useMemo(() => {
    const size = Math.max(1, Math.ceil(messages.length / BINS));
    return Array.from({ length: Math.ceil(messages.length / size) }, (_, i) => {
      const part = messages.slice(i * size, (i + 1) * size);
      let worst = null;
      let findings = 0;
      for (const message of part) {
        findings += message.findings.length;
        for (const f of message.findings) if (!worst || rank(f.severity) < rank(worst.severity)) worst = { severity: f.severity, message };
      }
      return { from: part[0].index + 1, to: part[part.length - 1].index + 1, worst, findings };
    });
  }, [messages]);
  return (
    <div className="space-y-2">
      <div className="flex h-20 items-end gap-0.5">
        {bins.map(({ from, to, worst, findings }) => {
          const where = from === to ? `Line ${count(from)}` : `Lines ${count(from)} to ${count(to)}`;
          if (!worst) return <span key={from} title={`${where}: nothing found`} className="h-1.5 min-w-0 flex-1 rounded-full bg-[var(--shade-5)]" />;
          const label = `${where}: ${plural(findings, 'finding')}, worst ${worst.severity.toLowerCase()}`;
          return <button key={from} type="button" title={label} aria-label={label} onClick={() => onSelect(worst.message)} className="min-w-0 flex-1 cursor-pointer rounded-md hover:opacity-70" style={{ height: `${100 - rank(worst.severity) * 22}%`, background: SEVERITIES[rank(worst.severity)].shade }} />;
        })}
      </div>
      <div className="flex justify-between text-xs tabular-nums text-[var(--text-muted)]"><span>Line {count(bins[0].from)}</span><span>Line {count(bins[bins.length - 1].to)}</span></div>
    </div>
  );
}

/** One problem, however many messages have it. */
function Issue({ issue, selectedLine, onSelect }) {
  const [all, setAll] = useState(false);
  const { severity, title, category, desc, remediation } = issue.findings[0];
  const lines = all ? issue.findings : issue.findings.slice(0, 10);
  const chip = (f) => (
    <button key={f.id} type="button" onClick={() => onSelect(f.line)} aria-pressed={selectedLine === f.line} className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs tabular-nums ${selectedLine === f.line ? 'fx-pill-on border-transparent' : 'border-[var(--border)] hover:bg-[var(--card-hover)]'}`}>
      Line {count(f.line)}
    </button>
  );
  return (
    <li className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-[var(--shadow-card)]">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><Severity id={severity} /><span className="text-xs text-[var(--text-muted)]">{category}</span></div>
          <h3 className="text-base font-semibold">{title}</h3>
          <p className="break-words text-sm text-[var(--text-muted)]">{desc}</p>
        </div>
        <p className="shrink-0 text-right"><span className="block text-3xl font-medium tabular-nums">{count(issue.findings.length)}</span><span className="text-xs text-[var(--text-muted)]">{issue.findings.length === 1 ? 'time' : 'times'}</span></p>
      </div>
      <p className="mt-4 rounded-xl bg-[var(--background)] px-4 py-3 text-sm"><span className="font-semibold">Fix: </span>{remediation}</p>
      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        {all ? <RowPager items={lines} pageSize={100}>{chip}</RowPager> : lines.map(chip)}
        {issue.findings.length > 10 && <button type="button" onClick={() => setAll(!all)} className="cursor-pointer px-2 text-xs font-medium underline underline-offset-4">{all ? 'Show fewer' : `Show all ${count(issue.findings.length)}`}</button>}
      </div>
    </li>
  );
}

function CopyButton({ text, label = 'Copy' }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await copyText(text());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return <button type="button" onClick={copy} className="fx-btn-secondary">{copied ? <Check className="h-4 w-4" /> : label === 'Copy' ? <Copy className="h-4 w-4" /> : <ClipboardCopy className="h-4 w-4" />} {copied ? 'Copied' : label}</button>;
}

function downloadCsv(findings) {
  const cell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const rows = findings.map((f) => [f.line, f.severity, f.category, f.title, f.desc, f.remediation].map(cell).join(','));
  const url = URL.createObjectURL(new Blob([['Line,Severity,Category,Title,Description,Remediation', ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' }));
  Object.assign(document.createElement('a'), { href: url, download: `security-audit-report-${Date.now()}.csv` }).click();
  URL.revokeObjectURL(url);
}

const reportOf = ({ messages, findings, score }) =>
  [
    `# Security Audit Report\n\n- **Grade**: ${getGradeInfo(score).grade} (${score}%)\n- **Vulnerabilities Found**: ${findings.length}\n- **Messages Audited**: ${messages.length}\n`,
    ...findings.map((f, i) => `### ${i + 1}. [${f.severity}] ${f.title} (Line ${f.line})\n- **Category**: ${f.category}\n- **Details**: ${f.desc}\n- **Remediation**: ${f.remediation || 'N/A'}\n`),
  ].join('\n');

function SearchBox({ value, onChange, placeholder }) {
  return (
    <div className="relative w-full sm:w-72">
      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="fx-input w-full !bg-[var(--card)] !pl-9" />
    </div>
  );
}

export default function SecurityAuditorPage() {
  const [log, setLog] = useState(null); // { text, name }
  const [rules, setRules] = useState(() => Object.fromEntries(AUDIT_RULES.map((r) => [r.id, r.defaultOn])));
  const [exchange, setExchange] = useState({ on: false, venue: 'cme' });
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState(false);
  useRememberLog('security-auditor', log, restored);
  const [tab, setTab] = useState('findings');
  const [severity, setSeverity] = useState(null);
  const [query, setQuery] = useState('');
  const [line, setLine] = useState(null); // of the message in the details pane

  useEffect(() => {
    setExchange({ on: localStorage.getItem('fixify-security-enforce-exchange') === 'true', venue: localStorage.getItem('fixify-security-exchange-venue') || 'cme' });
    setReady(true);
    let active = true;
    (async () => {
      const session = isWorkspaceSharingEnabled() ? await loadWorkspaceSession() : null;
      const kept = session?.rawText ? null : await loadRemembered('security-auditor');
      const text = session?.rawText || kept?.text || localStorage.getItem('fixify-security-raw');
      if (!active) return;
      if (text) setLog((current) => current || { text, name: kept?.name || 'Loaded log' });
      setRestored(true);
    })();
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    localStorage.setItem('fixify-security-enforce-exchange', String(exchange.on));
    localStorage.setItem('fixify-security-exchange-venue', exchange.venue);
  }, [ready, exchange]);

  const audit = useMemo(() => (log ? runAuditEngine(log.text, rules, exchange.on, exchange.venue) : null), [log, rules, exchange]);

  const load = (text, name) => {
    setLog({ text, name });
    setLine(null);
    setSeverity(null);
    setQuery('');
    localStorage.setItem('fixify-security-raw', text);
    if (isWorkspaceSharingEnabled() && text) setWorkspaceSession({ rawText: text, source: 'security-auditor' });
  };
  const reset = () => {
    setLog(null);
    setLine(null);
    setSeverity(null);
    setQuery('');
    setTab('findings');
    localStorage.removeItem('fixify-security-raw');
  };

  const q = query.trim().toLowerCase();
  const issues = useMemo(() => {
    const byTitle = new Map();
    for (const f of audit?.findings || []) {
      if (severity && f.severity !== severity) continue;
      if (q && ![f.title, f.category, f.severity, String(f.line)].some((text) => text.toLowerCase().includes(q))) continue;
      const key = `${f.severity} ${f.title}`;
      if (!byTitle.has(key)) byTitle.set(key, { key, findings: [] });
      byTitle.get(key).findings.push(f);
    }
    return [...byTitle.values()].sort((a, b) => rank(a.findings[0].severity) - rank(b.findings[0].severity) || b.findings.length - a.findings.length);
  }, [audit, severity, q]);
  const messages = useMemo(() => (audit?.messages || []).filter((m) => !q || [m.msgName, m.seqNum, m.sender].some((text) => text.toLowerCase().includes(q))), [audit, q]);
  const totals = useMemo(() => {
    const sums = Object.fromEntries(SEVERITIES.map((s) => [s.id, 0]));
    audit?.findings.forEach((f) => sums[f.severity]++);
    return sums;
  }, [audit]);

  const found = audit?.findings.length ?? 0;
  const affected = audit?.messages.filter((m) => m.findings.length).length ?? 0;
  const { grade, text: verdict } = getGradeInfo(audit?.score ?? 100);
  const selected = line === null ? null : audit?.messages.find((m) => m.index === line - 1);
  const tabs = [['findings', `Findings (${count(found)})`], ['inspector', 'Message Inspector'], ['settings', 'Safer settings']];

  return (
    <Workspace
      id="security"
      icon={ShieldAlert}
      title="FIX Security Auditor"
      description="Find leaked credentials, replays, injected fields and hijacked sessions in a log."
      actions={audit?.messages.length > 0 && <>
        <CopyButton label="Copy report" text={() => reportOf(audit)} />
        <button title="Export CSV" type="button" disabled={!found} onClick={() => downloadCsv(audit.findings)} className="fx-btn-primary"><Download className="h-4 w-4" /> Export CSV</button>
        <button title="Reset" type="button" onClick={reset} className="fx-btn-secondary"><RotateCcw className="h-4 w-4" /> Reset</button>
      </>}
      left={<>
        <LogSource log={log} detail={audit ? plural(audit.messages.length, 'message') : ''} onLoad={load} sample={DEMO_LOGS} action="Audit" placeholder="Paste FIX logs, one message per line…" />
        <PaneSection collapsible title="Checks">
          {AUDIT_RULES.map((rule) => (
            <label key={rule.id} className="flex cursor-pointer items-start justify-between gap-4">
              <span className="space-y-0.5"><span className="block text-sm font-medium">{rule.label}</span><span className="block text-xs text-[var(--text-muted)]">{rule.desc}</span></span>
              <input type="checkbox" checked={rules[rule.id]} onChange={(e) => setRules({ ...rules, [rule.id]: e.target.checked })} />
            </label>
          ))}
        </PaneSection>
        <PaneSection collapsible title="Exchange rules">
          <label className="flex cursor-pointer items-start justify-between gap-4">
            <span className="text-xs text-[var(--text-muted)]">Also check the messages against what one exchange requires.</span>
            <input type="checkbox" aria-label="Exchange rules" checked={exchange.on} onChange={(e) => setExchange({ ...exchange, on: e.target.checked })} />
          </label>
          {exchange.on && (
            <select aria-label="Exchange" value={exchange.venue} onChange={(e) => setExchange({ ...exchange, venue: e.target.value })} className="fx-input w-full">
              <option value="cme">CME iLink (FIX 4.2/4.4)</option>
              <option value="nasdaq">NASDAQ FIX Gateway (FIX 4.4)</option>
              <option value="ice">ICE FIX Trading (FIX 4.4)</option>
            </select>
          )}
        </PaneSection>
      </>}
      right={selected && <>
        <section aria-label="Message" className="space-y-1">
          <p className="text-base font-semibold">{selected.msgName}</p>
          <p className="text-sm text-[var(--text-muted)]">{selected.sender} to {selected.target}{selected.seqNum && `, number ${selected.seqNum}`}</p>
        </section>
        {selected.findings.map((f) => (
          <section key={f.id} aria-label="Finding" className="space-y-1.5 text-sm">
            <Severity id={f.severity} />
            <h3 className="font-semibold">{f.title}</h3>
            <p className="break-words text-[var(--text-muted)]">{f.desc}</p>
            <p><strong>Fix:</strong> {f.remediation}</p>
          </section>
        ))}
        <MessageDetails text={selected.raw} />
      </>}
      rightTitle={selected && `Line ${count(line)}`}
      onCloseRight={() => setLine(null)}
    >
      {!audit && <EmptyState icon={ShieldAlert} title="Load a log to audit it" onExample={() => load(DEMO_LOGS, 'Sample log')}>You get a grade, every problem with its fix, and the messages behind it. The log stays in your browser.</EmptyState>}
      {audit?.messages.length === 0 && <EmptyState icon={ShieldAlert} title="No FIX messages in this log">Load a log with one FIX message per line.</EmptyState>}
      {audit?.messages.length > 0 && <>
        <div className="@container"><div className="grid gap-3 @4xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <section aria-label="Result" className="flex flex-col items-center gap-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-card)] sm:flex-row">
            <Score score={audit.score} grade={grade} />
            <div className="w-full min-w-0 space-y-4">
              <div>
                <h2 className="text-2xl font-medium tracking-tight">{verdict}</h2>
                <p className="mt-1 text-sm text-[var(--text-muted)]">{found ? `${plural(found, 'finding')} in ${count(affected)} of ${plural(audit.messages.length, 'message')}.` : `Nothing found in ${plural(audit.messages.length, 'message')}.`}</p>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {SEVERITIES.map((s) => (
                  <button key={s.id} type="button" disabled={!totals[s.id]} aria-pressed={severity === s.id} title={`Each one lowers the score by ${s.cost}`} onClick={() => { setSeverity(severity === s.id ? null : s.id); setTab('findings'); }} className={`min-w-0 rounded-xl border p-2.5 text-left enabled:cursor-pointer enabled:hover:bg-[var(--card-hover)] disabled:opacity-50 ${severity === s.id ? 'border-[var(--primary)]' : 'border-[var(--border)]'}`}>
                    <span className="block h-1.5 rounded-full" style={{ background: totals[s.id] ? s.shade : 'var(--shade-5)' }} />
                    <span className="mt-2 block text-xl font-medium tabular-nums">{count(totals[s.id])}</span>
                    <span className="block truncate text-xs text-[var(--text-muted)]">{s.id}</span>
                  </button>
                ))}
              </div>
            </div>
          </section>
          <Panel title="Where in the log"><LogStrip messages={audit.messages} onSelect={(m) => setLine(m.index + 1)} /></Panel>
        </div></div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="fx-tab-group !bg-[var(--shade-5)]" role="group" aria-label="Show">
            {tabs.map(([id, label]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} className={`fx-tab ${tab === id ? 'active' : ''}`}>{label}</button>)}
          </div>
          {tab !== 'settings' && <SearchBox value={query} onChange={setQuery} placeholder={tab === 'findings' ? 'Severity, category, title or line' : 'Type, sequence or sender'} />}
        </div>

        {tab === 'findings' && (issues.length
          ? <ul className="space-y-3">{issues.map((issue) => <Issue key={issue.key} issue={issue} selectedLine={line} onSelect={setLine} />)}</ul>
          : <EmptyState icon={ShieldCheck} title={found ? 'No finding matches' : 'Nothing found'}>{found ? 'Try another word or severity.' : 'Every check that is switched on passed.'}</EmptyState>)}

        {tab === 'inspector' && (
          <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-card)]">
            <table className="fx-table">
              <thead><tr><th>Line</th><th>Sequence</th><th>Message</th><th>From</th><th>To</th><th>Findings</th></tr></thead>
              <tbody>
                <RowPager items={messages} pageSize={200} colSpan={6}>{(m) => (
                  <tr key={m.index} onClick={() => setLine(m.index + 1)} aria-selected={line === m.index + 1} className={`cursor-pointer ${line === m.index + 1 ? 'bg-[var(--primary-faint)]' : ''}`}>
                    <td>{count(m.index + 1)}</td>
                    <td>{m.seqNum || 'None'}</td>
                    <td className="font-medium text-[var(--foreground)]"><button type="button" className="cursor-pointer text-left">{m.msgName}</button></td>
                    <td>{m.sender}</td>
                    <td>{m.target}</td>
                    <td>{m.findings.length ? <Severity id={SEVERITIES[Math.min(...m.findings.map((f) => rank(f.severity)))].id} /> : 'None'}</td>
                  </tr>
                )}</RowPager>
              </tbody>
            </table>
          </div>
        )}

        {tab === 'settings' && (
          <ul className="grid gap-3 lg:grid-cols-2">
            {REMEDIATION_SETTINGS.map((s) => (
              <li key={s.key} className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-[var(--shadow-card)]">
                <div className="space-y-1.5"><h3 className="text-base font-semibold">{s.key}</h3><p className="text-sm text-[var(--text-muted)]">{s.desc}</p></div>
                <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--background)] p-2 pl-4"><code className="whitespace-pre-wrap break-all text-xs">{s.config}</code><CopyButton text={() => s.config} /></div>
              </li>
            ))}
          </ul>
        )}
      </>}
    </Workspace>
  );
}
