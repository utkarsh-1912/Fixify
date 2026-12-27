'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Copy, Download, FileText, Info, RotateCcw, ScanEye } from 'lucide-react';
import Dialog from '@/components/Dialog';
import LogSource from '@/components/LogSource';
import Option, { Field } from '@/components/Option';
import Panel from '@/components/Panel';
import Stats from '@/components/Stats';
import Tabs from '@/components/Tabs';
import Workspace, { EmptyState, PaneSection } from '@/components/Workspace';
import { copyText } from '@/lib/copyText';
import { sanitizeLog } from '@/lib/sanitizer';
import { useStoredState } from '@/lib/useStoredState';
import { isWorkspaceSharingEnabled, loadWorkspaceSession, setWorkspaceSession } from '@/lib/workspaceSession';

// A browser slows down on giant texts, so a large result is previewed; Download and Copy use all of it.
const PREVIEW_CHARS = 200000;
const SAMPLE_LOG = `8=FIX.4.4|9=122|35=A|49=SENDER_A|56=TARGET_B|34=1|52=20260716-12:00:00|554=MySecretPassword99|10=188|
8=FIX.4.4|9=154|35=D|49=SENDER_A|56=TARGET_B|34=2|52=20260716-12:00:05|11=CLORD_7788|55=MSFT|54=1|38=500|44=182.25|60=20260716-12:00:05|10=210|`;

const FLAG = { parse: (text) => text === 'true' };
const GROUPS = [
  ['credentials', 'Passwords and keys', 'Password (554), RawData (96), Signature (89)'],
  ['compIds', 'Firms and users', 'Sender (49), Target (56), OnBehalfOf (115) and their sub IDs'],
  ['accounts', 'Accounts and order IDs', 'Account (1), PartyID (448), ClOrdID (11), OrderID (37)'],
  ['ips', 'IP addresses', 'Anywhere in a message'],
  ['pii', 'Card numbers', 'Anywhere in a message'],
  ['prices', 'Prices', 'Price (44), StopPx (99), LastPx (31), AvgPx (6)'],
  ['sizes', 'Quantities', 'OrderQty (38), LastQty (32), CumQty (14)'],
];
const count = (n) => n.toLocaleString('en-US');
const size = (chars) => (chars < 1048576 ? `${Math.ceil(chars / 1024)} KB` : `${(chars / 1048576).toFixed(1)} MB`);

function Help({ onClose }) {
  return (
    <Dialog title="How the Log Sanitizer works" icon={Info} onClose={onClose}>
      <div className="space-y-3 text-sm text-[var(--text-muted)]">
        <p>It makes a copy of your log that you can share. The fields you choose are replaced, and the length (9) and checksum (10) of every message are worked out again, so other tools still accept it. The log never leaves your browser.</p>
        <p><strong className="text-[var(--foreground)]">One text</strong> replaces every hidden value with the same words.</p>
        <p><strong className="text-[var(--foreground)]">Stand-ins</strong> turn each value into a code made with your secret. The same value always gets the same code, so orders can still be followed.</p>
        <p><strong className="text-[var(--foreground)]">Rename tags</strong> writes another name for a tag, for example 55=SYM.</p>
        <p>Read the result before you share it: free text (58) can hold names that no rule knows.</p>
      </div>
    </Dialog>
  );
}

export default function LogSanitizerPage() {
  const [log, setLog] = useState(null); // { text, name }
  const [output, setOutput] = useState(null); // { text, stats, notes }
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [help, setHelp] = useState(false);

  const [credentials, setCredentials] = useState(true); // never remembered as off
  const [compIds, setCompIds] = useStoredState('fixify-sanitizer-maskCompIds', true, FLAG);
  const [accounts, setAccounts] = useStoredState('fixify-sanitizer-maskAccounts', true, FLAG);
  const [ips, setIps] = useStoredState('fixify-sanitizer-maskIpAddress', true, FLAG);
  const [pii, setPii] = useStoredState('fixify-sanitizer-maskFinancialPii', true, FLAG);
  const [prices, setPrices] = useStoredState('fixify-sanitizer-maskPrices', false, FLAG);
  const [sizes, setSizes] = useStoredState('fixify-sanitizer-maskSizes', false, FLAG);
  const [customTags, setCustomTags] = useStoredState('fixify-sanitizer-customTagsStr', '');
  const [remaps, setRemaps] = useStoredState('fixify-sanitizer-tagRemapsStr', '');
  const [replacement, setReplacement] = useStoredState('fixify-sanitizer-replacementStr', '[MASKED]');
  const [useHashing, setUseHashing] = useStoredState('fixify-sanitizer-useHashing', false, FLAG);
  const [salt, setSalt] = useState(''); // a secret: not kept
  const groups = { credentials, compIds, accounts, ips, pii, prices, sizes };
  const setters = { credentials: setCredentials, compIds: setCompIds, accounts: setAccounts, ips: setIps, pii: setPii, prices: setPrices, sizes: setSizes };

  useEffect(() => {
    if (!isWorkspaceSharingEnabled()) return undefined;
    let active = true;
    loadWorkspaceSession().then((session) => {
      if (active && session?.rawText) setLog({ text: session.rawText, name: 'Loaded log' });
    });
    return () => { active = false; };
  }, []);

  const load = (text, name) => {
    setLog(text.trim() ? { text, name } : null);
    setOutput(null);
    setError('');
  };
  const reset = () => {
    load('', '');
    Object.entries(setters).forEach(([key, set]) => set(key !== 'prices' && key !== 'sizes'));
    setCustomTags('');
    setRemaps('');
    setReplacement('[MASKED]');
    setUseHashing(false);
    setSalt('');
  };

  const sanitize = async () => {
    setBusy(true);
    setError('');
    setProgress(0);
    if (isWorkspaceSharingEnabled()) setWorkspaceSession({ rawText: log.text, source: 'sanitizer' });
    try {
      const { output: text, stats, warnings } = await sanitizeLog(log.text, { groups, customTags, remaps, replacement, useHashing, salt, onProgress: setProgress });
      setOutput({ text, stats, notes: stats.skippedLines ? [...warnings, `${count(stats.skippedLines)} ${stats.skippedLines === 1 ? 'line is' : 'lines are'} not FIX and stayed as they were. Check them before sharing.`] : warnings });
    } catch (e) {
      setOutput(null);
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    if (!(await copyText(output.text))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([output.text], { type: 'text/plain;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: 'sanitized_fix_logs.log' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const notes = error ? [error] : output?.notes || [];
  const change = output?.stats.byteReduction || 0;

  return (
    <Workspace
      id="sanitizer" icon={ScanEye} title="Log Sanitizer" description="Make a copy of a log that is safe to share. Lengths and checksums stay valid." onInfo={() => setHelp(true)}
      actions={<>
        {output && <button type="button" title="Download the sanitized log" onClick={download} className="fx-btn-primary"><Download className="h-4 w-4" /> Download</button>}
        {log && <button type="button" title="Reset" aria-label="Reset" onClick={reset} className="fx-icon-btn"><RotateCcw aria-hidden="true" /></button>}
      </>}
      left={<>
        <LogSource log={log} detail={log ? size(log.text.length) : ''} onLoad={load} sample={SAMPLE_LOG} busy={busy} action="Use this log" placeholder="Paste FIX messages, one per line…" />
        <PaneSection collapsible title="What to hide">
          <div className="space-y-3">{GROUPS.map(([key, label, hint]) => <Option key={key} label={label} hint={hint} checked={groups[key]} onChange={setters[key]} />)}</div>
          <div className="pt-1"><Field label="Other tags, separated by commas"><input value={customTags} onChange={(e) => setCustomTags(e.target.value)} placeholder="58, 5001" className="fx-input w-full" /></Field></div>
        </PaneSection>
        <PaneSection collapsible title="What to put instead">
          <Tabs label="What to put instead" value={useHashing ? 'codes' : 'text'} onChange={(id) => setUseHashing(id === 'codes')} options={[{ id: 'text', label: 'One text' }, { id: 'codes', label: 'Stand-ins' }]} />
          {useHashing
            ? <Field label="Secret" hint="The same secret gives the same codes. It is not saved."><input value={salt} onChange={(e) => setSalt(e.target.value)} placeholder="Needed to make the codes" autoComplete="off" className="fx-input w-full font-mono" /></Field>
            : <Field label="Text"><input value={replacement} onChange={(e) => setReplacement(e.target.value)} placeholder="[MASKED]" className="fx-input w-full" /></Field>}
          <Field label="Rename tags"><input value={remaps} onChange={(e) => setRemaps(e.target.value)} placeholder="55=SYM, 1=ACCT" className="fx-input w-full" /></Field>
        </PaneSection>
      </>}
      leftFooter={<button type="button" onClick={sanitize} disabled={busy || !log || (useHashing && !salt)} title={!log ? 'Load a log first' : useHashing && !salt ? 'Enter a secret first' : undefined} className="fx-btn-primary w-full"><ScanEye className="h-4 w-4" aria-hidden="true" /> {busy ? `Sanitizing… ${Math.round(progress * 100)}%` : 'Sanitize'}</button>}
      leftTitle="Log and rules"
    >
      {notes.length > 0 && (
        <div role="status" className="flex items-start gap-2.5 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-2.5 py-2 text-sm">
          <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${error ? 'text-bad' : 'text-warn'}`} aria-hidden="true" />
          <div className="space-y-1">{notes.map((note) => <p key={note}>{note}</p>)}</div>
        </div>
      )}
      {!output ? (
        <EmptyState start icon={ScanEye} title={log ? 'Ready to sanitize' : 'Load a log to sanitize'} onExample={log ? undefined : () => load(SAMPLE_LOG, 'Sample log')}>
          {log ? 'Choose what to hide on the left, then press Sanitize.' : 'The safe copy appears here.'}
        </EmptyState>
      ) : <>
        <Stats items={[
          { label: 'Messages', value: count(output.stats.messageCount) },
          { label: 'Values hidden', value: count(output.stats.fieldsMasked) },
          { label: 'Change in size', value: change === 0 ? 'None' : `${change > 0 ? '−' : '+'}${count(Math.abs(change))} bytes` },
        ]} />
        <Panel
          icon={FileText} title="Sanitized log" className="ws-fill"
          actions={<button type="button" onClick={copy} className="fx-btn-secondary fx-btn-sm">{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Copied' : 'Copy'}</button>}
        >
          {output.text.length > PREVIEW_CHARS && <p className="mb-2 text-xs text-[var(--text-muted)]">The first {count(PREVIEW_CHARS)} of {count(output.text.length)} characters. Download and Copy give all of it.</p>}
          <pre className="whitespace-pre-wrap break-all font-mono text-xs leading-relaxed">{output.text.slice(0, PREVIEW_CHARS)}</pre>
        </Panel>
      </>}
      {help && <Help onClose={() => setHelp(false)} />}
    </Workspace>
  );
}
