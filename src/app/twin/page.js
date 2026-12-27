'use client';

import { loadRemembered, useRememberLog } from '@/lib/rememberedLog';
import { copyText } from '@/lib/copyText';
import { useEffect, useMemo, useState } from 'react';
import { Check, CircleHelp, Copy, Download, Fingerprint, History, RotateCcw, Send, ShieldCheck, ShieldX } from 'lucide-react';
import LogSource from '@/components/LogSource';
import MessageDetails from '@/components/MessageDetails';
import Panel from '@/components/Panel';
import Stats from '@/components/Stats';
import Tabs from '@/components/Tabs';
import Workspace, { EmptyState, PaneSection } from '@/components/Workspace';
import { toWire } from '@/lib/fixFileDiff';
import { tagNameIn } from '@/lib/fixVersions';
import { REQUEST_NAMES, describeRule, learnTwins, matches, predict, rulebookText, sampleTwinLog } from '@/lib/twinEngine';
import { practiceOrders, respond } from '@/lib/twinPractice';
import { PLAIN_TEXT } from '@/lib/plainText';

const COLOURS = [1, 2, 3, 4, 5].map((n) => `var(--shade-${n})`);
const colourOf = (i) => COLOURS[i % COLOURS.length];
const count = (n) => n.toLocaleString('en-US');
const plural = (n, word) => `${count(n)} ${word}${n === 1 ? '' : 's'}`;
const SAMPLE_ORDER = '8=FIX.4.4|35=D|49=TRADER|56=BROKER-X|11=NEW-1|55=AAPL|54=1|38=150|40=1|59=0|';

/** The rejections split by the rule that explains them; the hatched part has no explanation. */
function CauseRing({ causes, total }) {
  const length = 2 * Math.PI * 62;
  let from = 0;
  return (
    <svg viewBox="0 0 180 180" className="h-44 w-44 shrink-0" role="img" aria-label={`${plural(total, 'rejection')} by cause`}>
      <defs>
        <pattern id="twin-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="5" stroke="var(--text-muted)" strokeWidth="2" />
        </pattern>
      </defs>
      <circle cx="90" cy="90" r="78" fill="none" stroke="var(--border)" />
      <g transform="rotate(-90 90 90)">
        {causes.map(({ key, size, colour }) => {
          const share = (size / total) * length;
          const start = from;
          from += share;
          return <circle key={key} cx="90" cy="90" r="62" fill="none" stroke={colour ?? 'url(#twin-hatch)'} strokeWidth="24" strokeDasharray={`${Math.max(share - 2, 0.5)} ${length}`} strokeDashoffset={-start} />;
        })}
      </g>
      <text x="90" y="93" textAnchor="middle" fontSize="28" fontWeight="500" fill="var(--foreground)">{count(total)}</text>
      <text x="90" y="110" textAnchor="middle" fontSize="11" fill="var(--text-muted)">rejected</text>
    </svg>
  );
}

const VERDICTS = {
  accepted: { icon: ShieldCheck, tone: 'badge-success', title: 'Likely accepted', text: 'It breaks no rule, and orders like this were accepted before.' },
  rejected: { icon: ShieldX, tone: 'badge-danger', title: 'Will likely be rejected' },
  unknown: { icon: CircleHelp, tone: 'badge-warn', title: 'Not sure', text: 'It breaks no known rule, but the log never shows this being accepted:' },
};

function OrderCheck({ twin }) {
  const [order, setOrder] = useState('');
  const result = useMemo(() => (order.trim() ? predict(twin, order) : null), [twin, order]);
  const verdict = result && VERDICTS[result.verdict];
  return (
    <PaneSection title="Check an order" actions={twin.counterparty === 'BROKER-X' && !order && <button type="button" onClick={() => setOrder(SAMPLE_ORDER)} className="fx-btn-secondary">Try one</button>}>
      <textarea {...PLAIN_TEXT} value={order} onChange={(e) => setOrder(e.target.value)} aria-label="Order to check" placeholder="Paste a FIX message before you send it…" className="fx-input block h-24 w-full resize-y" />
      <div role="status" className="space-y-2 text-sm">
        {result?.error && <p className="text-warn">{result.error}</p>}
        {verdict && <span className={`${verdict.tone} !text-sm`}><verdict.icon className="h-4 w-4" aria-hidden="true" /> {verdict.title}</span>}
        {verdict?.text && <p className="text-[var(--text-muted)]">{verdict.text}</p>}
        {result?.verdict === 'rejected' && result.broken.map((rule) => (
          <p key={rule.id}>{describeRule(rule, twin.version)}. <span className="text-[var(--text-muted)]">Usual answer: “{rule.reasons[0].text}”</span></p>
        ))}
        {result?.verdict === 'unknown' && result.news.map(({ tag, value, why, range }) => (
          <p key={tag}>
            {tagNameIn(tag, twin.version) || 'Tag'} ({tag}) {{ field: 'was never sent', value: `was never ${value}`, range: `was only between ${range?.map(count).join(' and ')}` }[why]}
          </p>
        ))}
      </div>
    </PaneSection>
  );
}

function RuleDetails({ rule, twin }) {
  const [at, setAt] = useState(0);
  const { message, answer } = rule.evidence[Math.min(at, rule.evidence.length - 1)];
  return (
    <>
      <section aria-label="Rule" className="space-y-3">
        <p className="text-base font-semibold leading-snug">{describeRule(rule, twin.version)}</p>
        <ul className="space-y-1 text-sm text-[var(--text-muted)]">
          {rule.reasons.slice(0, 4).map((r) => <li key={r.text}>“{r.text}” · {count(r.count)}</li>)}
        </ul>
        <div className="flex items-center justify-between gap-2 text-sm">
          <span>Order {count(at + 1)} of {count(rule.evidence.length)} <span className="text-[var(--text-muted)]">(line {count(message.lineNumber)}, answered on line {count(answer.lineNumber)})</span></span>
          <span className="flex gap-1.5">
            <button type="button" disabled={at === 0} onClick={() => setAt(at - 1)} className="fx-btn-secondary">Previous</button>
            <button type="button" disabled={at >= rule.evidence.length - 1} onClick={() => setAt(at + 1)} className="fx-btn-secondary">Next</button>
          </span>
        </div>
      </section>
      <MessageDetails text={toWire(message)} />
    </>
  );
}

const dayOf = (request) => {
  const m = /^(\d{4})(\d\d)(\d\d)-(\d\d:\d\d)/.exec(request.tags['52'] || '');
  return m ? `${m[1]}-${m[2]}-${m[3]} at ${m[4]} UTC` : `line ${count(request.message.lineNumber)}`;
};

/** What the counterparty began or stopped rejecting during the log. */
function Changes({ twin, onSelect }) {
  if (!twin.changes.length) return null;
  return (
    <Panel icon={History} title={`${twin.counterparty} changed during this log`}>
      <ul className="space-y-3">
        {twin.changes.map((change) => {
          const covered = [...change.accepted, ...change.evidence].sort((a, b) => a.message.lineNumber - b.message.lineNumber);
          const step = Math.max(1, Math.ceil(covered.length / 60));
          return (
            <li key={`${change.kind} ${change.id}`}>
              <button type="button" onClick={() => onSelect(change)} className="w-full cursor-pointer rounded-xl border border-[var(--border)] p-3 text-left hover:bg-[var(--card-hover)]">
                <span className="block text-[0.9375rem] font-medium">{change.kind === 'began' ? 'Now rejects' : 'No longer rejects'} orders where {describeRule(change, twin.version)}</span>
                <span className="mt-1 block text-sm text-[var(--text-muted)]">Since {dayOf(change.turn)}. {change.kind === 'began' ? `${count(change.accepted.length)} accepted before, ${count(change.evidence.length)} rejected since.` : `${count(change.evidence.length)} rejected before, ${count(change.accepted.length)} accepted since.`}</span>
                <span className="mt-3 flex h-6 gap-0.5" role="img" aria-label="Orders in the order they were sent: outlined was accepted, filled was rejected">
                  {covered.filter((_, i) => i % step === 0).map((r) => <span key={r.message.lineNumber} className={`min-w-0 flex-1 rounded-sm border border-[var(--primary-border)] ${r.outcome === 'rejected' ? 'bg-[var(--primary)]' : ''}`} />)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** Send orders to the twin and see it answer as the real counterparty did. */
function Practice({ twin }) {
  const orders = useMemo(() => practiceOrders(twin), [twin]);
  const [order, setOrder] = useState(orders[0]?.order ?? '');
  const [sent, setSent] = useState([]);
  const [error, setError] = useState('');
  const send = () => {
    const answer = respond(twin, order.trim(), { step: sent.length + 1 });
    setError(answer.error ?? (answer.reply ? '' : 'The log holds no accepted order, so there is no answer to imitate.'));
    if (answer.reply) setSent([...sent, { ...answer, order: order.trim() }]);
  };
  const said = { accepted: 'Accepted', rejected: 'Rejected', unknown: 'Accepted, but not sure' };
  return (
    <div className="@container"><div className="grid gap-3 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <Panel title="Your order">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <p className="text-sm text-[var(--text-muted)]">Start from an order that:</p>
            <div className="flex flex-col gap-1.5">
              {orders.map((o) => (
                <button key={o.rule?.id ?? 'ok'} type="button" aria-pressed={o.order === order} onClick={() => setOrder(o.order)} className={`cursor-pointer rounded-xl border px-2.5 py-2 text-left text-sm ${o.order === order ? 'border-[var(--primary)]' : 'border-[var(--border)] hover:bg-[var(--card-hover)]'}`}>
                  {o.rule ? `Breaks: ${describeRule(o.rule, twin.version)}` : 'Should be accepted'}
                </button>
              ))}
            </div>
          </div>
          <textarea {...PLAIN_TEXT} value={order} onChange={(e) => setOrder(e.target.value)} aria-label="Practice order" className="fx-input block h-32 w-full resize-y" />
          {error && <p role="alert" className="text-sm text-bad">{error}</p>}
          <button type="button" onClick={send} disabled={!order.trim()} className="fx-btn-primary"><Send className="h-4 w-4" /> Send to {twin.counterparty}</button>
          <p className="text-xs text-[var(--text-muted)]">Nothing leaves your browser. The answers imitate the ones in your log.</p>
        </div>
      </Panel>
      <Panel title="Conversation" actions={sent.length > 0 && <button type="button" onClick={() => setSent([])} className="fx-btn-secondary">Clear</button>}>
        {sent.length === 0 && <p className="text-sm text-[var(--text-muted)]">Send an order to see what {twin.counterparty} would answer.</p>}
        <ol aria-label="Conversation" className="space-y-5">
          {sent.map((s, i) => (
            <li key={i} className="space-y-2">
              <p className="ml-10 break-all rounded-2xl rounded-br-md bg-[var(--shade-5)] px-3 py-2 font-mono text-xs leading-relaxed">{s.order}</p>
              <div className="mr-10 space-y-2 rounded-2xl rounded-bl-md border border-[var(--border)] px-3 py-2">
                <p className="text-sm font-semibold">{said[s.verdict]}{s.broken[0] && <span className="font-normal text-[var(--text-muted)]">: {describeRule(s.broken[0], twin.version)}</span>}</p>
                <p className="break-all font-mono text-xs leading-relaxed text-[var(--text-muted)]">{s.reply}</p>
              </div>
            </li>
          )).reverse()}
        </ol>
      </Panel>
    </div></div>
  );
}

function Result({ twin, selected, onSelect }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [twin]);
  const text = () => rulebookText(twin);
  const download = () => {
    const url = URL.createObjectURL(new Blob([text()], { type: 'text/plain' }));
    Object.assign(document.createElement('a'), { href: url, download: `${twin.counterparty.replace(/[^\w.-]/g, '_')}-rules.txt` }).click();
    URL.revokeObjectURL(url);
  };

  // An order may break several rules; the ring counts it once.
  const causes = useMemo(() => {
    const sizes = twin.rules.map(() => 0);
    new Set(twin.rules.flatMap((r) => r.evidence)).forEach((request) => sizes[twin.rules.findIndex((rule) => matches(rule, request.tags))]++);
    return [...twin.rules.map((rule, i) => ({ key: rule.id, size: sizes[i], colour: colourOf(i) })), { key: 'unexplained', size: twin.unexplained.length }].filter((c) => c.size);
  }, [twin]);
  const explained = twin.rejected - twin.unexplained.length;

  return (
    <>
      <Stats
        items={[
          { label: REQUEST_NAMES[twin.type], value: count(twin.total), hint: twin.unanswered ? `${count(twin.unanswered)} without an answer` : 'All answered' },
          { label: 'Accepted', value: count(twin.accepted) },
          { label: 'Rejected', value: count(twin.rejected) },
          { label: 'Rules found', value: count(twin.rules.length), hint: twin.rejected ? `Explain ${count(explained)} of ${count(twin.rejected)}` : undefined },
        ]}
      />
      <Changes twin={twin} onSelect={onSelect} />
      <div className="@container"><div className="grid gap-3 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
        <Panel
          title={`What ${twin.counterparty} rejects`}
          actions={twin.rules.length > 0 && <>
            <button type="button" onClick={async () => { await copyText(text()); setCopied(true); }} className="fx-btn-secondary">{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? 'Copied' : 'Copy'}</button>
            <button type="button" onClick={download} className="fx-btn-primary"><Download className="h-4 w-4" /> Rulebook</button>
          </>}
        >
          {twin.rules.length === 0 && (
            <p className="text-sm text-[var(--text-muted)]">
              {twin.rejected === 0 ? 'Nothing was rejected, so there is nothing to learn yet.' : twin.accepted === 0 ? 'Nothing was accepted, so there is nothing to compare the rejections with.' : 'No rule fits these rejections without an accepted order contradicting it. A longer log may help.'}
            </p>
          )}
          <ol className="space-y-2">
            {twin.rules.map((rule, i) => (
              <li key={rule.id}>
                <button type="button" aria-pressed={selected === rule} onClick={() => onSelect(rule)} className={`flex w-full cursor-pointer items-start gap-4 rounded-xl border p-3 text-left hover:bg-[var(--card-hover)] ${selected === rule ? 'border-[var(--primary)]' : 'border-[var(--border)]'}`}>
                  <span className="mt-1 h-4 w-4 shrink-0 rounded-md" style={{ background: colourOf(i) }} aria-hidden="true" />
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="block text-[0.9375rem] font-medium">{describeRule(rule, twin.version)}</span>
                    <span className="block truncate text-sm text-[var(--text-muted)]">“{rule.reasons[0].text}”</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-xl font-medium tabular-nums">{count(rule.evidence.length)}</span>
                    <span className="block text-xs text-[var(--text-muted)]">rejected{rule.kind ? ' since the change' : ', 0 accepted'}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </Panel>
        <div className="space-y-3">
          {twin.rejected > 0 && (
            <Panel title="Causes">
              <div className="flex flex-col items-center gap-3">
                <CauseRing causes={causes} total={twin.rejected} />
                {twin.unexplained.length > 0 && (
                  <div className="w-full space-y-1 text-sm">
                    <p className="flex items-center gap-2 font-medium"><span className="fx-hatch h-4 w-4 rounded-md border border-[var(--border)] text-[var(--text-muted)]" aria-hidden="true" /> Not explained: {count(twin.unexplained.length)}</p>
                    <ul className="space-y-0.5 text-[var(--text-muted)]">
                      {twin.unexplainedReasons.slice(0, 5).map((r) => <li key={r.text} className="flex justify-between gap-3"><span className="truncate" title={r.text}>{r.text}</span><span>{count(r.count)}</span></li>)}
                    </ul>
                  </div>
                )}
              </div>
            </Panel>
          )}
          <Panel title="How far to trust it">
            <p className="text-sm text-[var(--text-muted)]">
              {twin.trial
                ? <>Rules learned from the first 70% of this log were tried on the other {plural(twin.trial.orders, 'message')}. They foresaw <strong className="text-[var(--foreground)]">{count(twin.trial.caught)} of {plural(twin.trial.rejects, 'rejection')}</strong>, with {plural(twin.trial.falseAlarms, 'false alarm')}.</>
                : 'The log is too short to test the rules on messages they were not learned from. Treat them as hints.'}
            </p>
          </Panel>
        </div>
      </div></div>
    </>
  );
}

export default function TwinPage() {
  const [log, setLog] = useState(null);
  const [restored, setRestored] = useState(false);
  useRememberLog('twin', log, restored);
  useEffect(() => {
    let active = true;
    loadRemembered('twin').then((kept) => {
      if (!active) return;
      if (kept) setLog((current) => current || kept);
      setRestored(true);
    });
    return () => { active = false; };
  }, []);
  const [twins, setTwins] = useState(null);
  const [key, setKey] = useState(null);
  const [rule, setRule] = useState(null);
  const [view, setView] = useState('rules');

  // Learning a large log takes a moment, so the page first shows that it is busy.
  useEffect(() => {
    if (!log) return undefined;
    const timer = setTimeout(() => {
      const found = learnTwins(log.text);
      setTwins(found);
      setKey(found[0]?.key ?? null);
    }, 30);
    return () => clearTimeout(timer);
  }, [log]);

  const load = (text, name) => {
    setTwins(null);
    setRule(null);
    setLog({ text, name });
  };
  const reset = () => {
    setLog(null);
    setTwins(null);
    setRule(null);
    setView('rules');
  };
  const [sample, setSample] = useState('');
  useEffect(() => setSample(sampleTwinLog(600, { changeAt: 420 })), []);
  const twin = twins?.find((t) => t.key === key);

  return (
    <Workspace
      id="twin"
      icon={Fingerprint}
      title="Counterparty Twin"
      description="Learn what a broker rejects from past logs, check an order, and practise against it."
      actions={log && <>
        {twin && <Tabs label="View" options={[{ id: 'rules', label: 'Rulebook' }, { id: 'practice', label: 'Practise' }]} value={view} onChange={(v) => { setView(v); setRule(null); }} />}
        <button type="button" onClick={reset} className="fx-btn-secondary"><RotateCcw className="h-4 w-4" /> Reset</button></>}
      left={<>
        <LogSource log={log} busy={Boolean(log && !twins)} detail={twins ? plural(twins.reduce((sum, t) => sum + t.total, 0), 'order message') : ''} onLoad={load} sample={sample} action="Learn" placeholder="Paste a log with orders and the answers to them…" />
        {twins?.length > 1 && (
          <PaneSection collapsible title="Counterparty">
            <div className="space-y-1.5">
              {twins.map((t) => (
                <button key={t.key} type="button" aria-pressed={t === twin} onClick={() => { setKey(t.key); setRule(null); }} className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-2.5 py-2 text-left text-sm ${t === twin ? 'border-[var(--primary)]' : 'border-[var(--border)] hover:bg-[var(--card-hover)]'}`}>
                  <span className="min-w-0"><span className="block truncate font-medium">{t.counterparty}</span><span className="text-xs text-[var(--text-muted)]">{REQUEST_NAMES[t.type]}</span></span>
                  <span className="text-xs text-[var(--text-muted)]">{plural(t.rules.length, 'rule')}</span>
                </button>
              ))}
            </div>
          </PaneSection>
        )}
        {twin && <OrderCheck key={twin.key} twin={twin} />}
      </>}
      right={rule && twin ? <RuleDetails key={rule.id} rule={rule} twin={twin} /> : null}
      rightTitle="Evidence"
      onCloseRight={() => setRule(null)}
    >
      {twin && view === 'rules' && <Result twin={twin} selected={rule} onSelect={setRule} />}
      {twin && view === 'practice' && <Practice key={twin.key} twin={twin} />}
      {twins?.length === 0 && <EmptyState icon={Fingerprint} title="No orders in this log">It needs orders, changes or cancels (35=D, G or F) together with the answers to them.</EmptyState>}
      {log && !twins && <EmptyState busy title="Learning…" />}
      {!log && <EmptyState icon={Fingerprint} title="Every counterparty has unwritten rules" onExample={() => load(sample, 'Sample log')}>Load a log with orders and the answers to them. You get the rules behind the rejections, each with the messages that prove it. The log stays in your browser.</EmptyState>}
    </Workspace>
  );
}
