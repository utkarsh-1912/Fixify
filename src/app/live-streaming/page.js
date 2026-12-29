'use client';

import { useEffect, useRef, useState } from 'react';
import { Activity, Download, Maximize2, Pause, Play, Radio, RotateCcw, Square } from 'lucide-react';
import Dialog from '@/components/Dialog';
import Facts from '@/components/Facts';
import MessageDetails from '@/components/MessageDetails';
import Option, { Field } from '@/components/Option';
import Chips from '@/components/Chips';
import Panel from '@/components/Panel';
import SearchBox from '@/components/SearchBox';
import Stats from '@/components/Stats';
import Tabs from '@/components/Tabs';
import Workspace, { EmptyState, PaneSection } from '@/components/Workspace';
import { LatencyStats, SequenceTracker, compileAlertPattern, computeLatencyMs, createFeedGenerator, evaluateAlerts, parseWsUrl, splitFixMessages } from '@/lib/feedEngine';
import { validateFIXMessage } from '@/lib/fixParser';
import { useStoredState } from '@/lib/useStoredState';
import LatencyChart from './LatencyChart';

const KEEP = 1000; // messages held in memory
const CHART = 60;
const CHECK_AFTER_MS = 5 * 60 * 1000;
const NO_STATS = { count: 0, gaps: 0, avg: 0, p95: 0, p99: 0 };
const STATE = {
  off: ['Not connected', ''], connecting: ['Connecting', 'text-warn'], open: ['Connected', 'text-ok'], error: ['Connection failed', 'text-bad'], idle: ['Stopped: nobody was watching', 'text-warn'],
};
const FLAG = { parse: (text) => text === 'true' };
const count = (n) => n.toLocaleString('en-US');

function beep() {
  try {
    const audio = new (window.AudioContext || window.webkitAudioContext)();
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = 600;
    volume.gain.value = 0.05;
    tone.connect(volume).connect(audio.destination);
    tone.start();
    tone.stop(audio.currentTime + 0.1);
    tone.onended = () => audio.close();
  } catch { /* no sound on this device */ }
}

export default function LiveFeedPage() {
  const [source, setSource] = useStoredState('fixify-live-source', 'simulated');
  const [profile, setProfile] = useStoredState('fixify-live-profile', 'order-gateway');
  const [url, setUrl] = useStoredState('fixify-live-url', 'ws://localhost:8080');
  const [limit, setLimit] = useStoredState('fixify-live-limit', '20');
  const [pattern, setPattern] = useStoredState('fixify-live-pattern', '35=3|35=9|39=8');
  const [sound, setSound] = useStoredState('fixify-live-sound', false, FLAG);
  const [notify, setNotify] = useStoredState('fixify-live-notify', false, FLAG);
  const [state, setState] = useState('off');
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [messages, setMessages] = useState([]); // newest last
  const [stats, setStats] = useState(NO_STATS);
  const [error, setError] = useState('');
  const [type, setType] = useState('');
  const [query, setQuery] = useState('');
  const [alertsOnly, setAlertsOnly] = useState(false);
  const [selected, setSelected] = useState(null);
  const [large, setLarge] = useState(false);
  const [asking, setAsking] = useState(false);
  const [countdown, setCountdown] = useState(10);

  const feed = useRef({ timer: null, socket: null, check: null, sequence: new SequenceTracker(), latency: new LatencyStats(), next: 0 });
  const held = useRef(false); // paused, or asking whether anyone is watching
  held.current = paused || asking;

  const receive = (raw, given = null) => {
    const parsed = raw?.trim() && validateFIXMessage(raw);
    if (!parsed) return;
    const { tags } = parsed;
    // The simulation supplies a latency; a real feed is measured from SendingTime (52).
    const latency = given ?? computeLatencyMs(tags['52'], Date.now(), { skewToleranceMs: 1000 }) ?? 0;
    const seqStatus = feed.current.sequence.observe(tags['49'], tags);
    const threshold = parseFloat(limit);
    const reasons = evaluateAlerts({ raw, latency, seqStatus }, { latencyThresholdMs: Number.isFinite(threshold) ? threshold : null, rx: compileAlertPattern(pattern).rx });
    const isGap = seqStatus.status === 'gap';
    if (reasons.length) {
      if (sound) beep();
      if (notify && 'Notification' in window && Notification.permission === 'granted') new Notification('FIXify alert', { body: `Message ${tags['34'] || ''}: ${reasons.join(', ')}` });
    }
    feed.current.latency.add(latency);
    const { count: total, avg, p95, p99 } = feed.current.latency.snapshot();
    feed.current.next += 1;
    const item = { id: feed.current.next, time: new Date().toLocaleTimeString(), seq: tags['34'] || '', sender: tags['49'], target: tags['56'], msgType: tags['35'] || '', msgName: parsed.msgTypeName || 'Unknown', latency, isGap, reasons, raw };
    setMessages((all) => [...all.slice(1 - KEEP), item]);
    setStats((s) => ({ count: total, gaps: s.gaps + (isGap ? 1 : 0), avg, p95, p99 }));
  };
  // Timers and sockets outlive a render, so they always call the newest version, with the current alert settings.
  const latest = useRef(receive);
  latest.current = receive;

  const stop = (next = 'off') => {
    clearInterval(feed.current.timer);
    clearTimeout(feed.current.check);
    const { socket } = feed.current;
    feed.current.socket = null;
    socket?.close();
    setRunning(false);
    setPaused(false);
    setAsking(false);
    setState(next);
  };
  const watch = () => {
    clearTimeout(feed.current.check);
    feed.current.check = setTimeout(() => { setCountdown(10); setAsking(true); }, CHECK_AFTER_MS);
  };
  const clear = () => {
    setMessages([]);
    setStats(NO_STATS);
    setSelected(null);
    setError('');
    feed.current.sequence.reset();
    feed.current.latency = new LatencyStats();
  };
  const start = () => {
    clear();
    if (source === 'websocket') {
      const checked = parseWsUrl(url, { pageProtocol: window.location.protocol });
      if (checked.error) { setError(checked.error); setState('error'); return; }
      let socket;
      try { socket = new WebSocket(checked.url); } catch (e) { setError(e.message); setState('error'); return; }
      feed.current.socket = socket;
      setState('connecting');
      const mine = () => feed.current.socket === socket;
      socket.onopen = () => mine() && setState('open');
      socket.onmessage = (e) => { if (mine() && !held.current && typeof e.data === 'string') splitFixMessages(e.data).forEach((m) => latest.current(m)); };
      socket.onclose = (e) => {
        if (!mine()) return;
        if (!e.wasClean) setError(`No connection to ${checked.url}. Check the address, and that the server is running.`);
        stop(e.wasClean ? 'off' : 'error');
      };
    } else {
      setState('connecting');
      const generator = createFeedGenerator({ profile, seed: Date.now() & 0xffffffff });
      feed.current.timer = setInterval(() => {
        if (held.current) return;
        const m = generator.next();
        setState(m.state === 'ESTABLISHED' ? 'open' : 'connecting');
        latest.current(m.raw, m.latency);
      }, 1500);
    }
    setRunning(true);
    watch();
  };

  useEffect(() => {
    const open = feed.current;
    return () => { clearInterval(open.timer); clearTimeout(open.check); const { socket } = open; open.socket = null; socket?.close(); };
  }, []);
  useEffect(() => {
    if (!asking) return undefined;
    const timer = setInterval(() => setCountdown((n) => n - 1), 1000);
    return () => clearInterval(timer);
  }, [asking]);
  useEffect(() => {
    if (asking && countdown <= 0) stop('idle');
    // `stop` only touches refs and setters.
  }, [asking, countdown]);

  const save = () => {
    const link = URL.createObjectURL(new Blob([messages.map((m) => m.raw).join('\n')], { type: 'text/plain;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: link, download: 'live-feed.log' }).click();
    setTimeout(() => URL.revokeObjectURL(link), 1000);
  };
  const q = query.trim().toLowerCase();
  const shown = messages.filter((m) => (!type || m.msgType === type) && (!alertsOnly || m.reasons.length > 0 || m.isGap) && (!q || `${m.seq} ${m.msgName} ${m.raw}`.toLowerCase().includes(q))).slice(-200).reverse();
  const seenTypes = [...new Map(messages.map((m) => [m.msgType, m.msgName]))].sort((a, b) => a[1].localeCompare(b[1]));
  const alerts = messages.filter((m) => m.reasons.length > 0).length;
  const patternError = compileAlertPattern(pattern).error;
  const legend = (
    <p className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
      {parseFloat(limit) > 0 && <span className="flex items-center gap-1.5"><span className="w-5 border-t-2 border-dashed border-bad" aria-hidden="true" />{parseFloat(limit)} ms limit</span>}
      <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-bad" aria-hidden="true" />Alert</span>
    </p>
  );
  const chart = <LatencyChart points={messages.slice(-CHART)} limit={parseFloat(limit)} />;

  return (
    <Workspace
      id="live" icon={Radio} title="Live FIX Feed" description="Watch simulated or real FIX traffic and get told about gaps, rejects and slow messages."
      extra={<span role="status" className={`inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-xs font-medium tracking-normal ${paused ? 'text-warn' : STATE[state][1] || 'text-[var(--text-muted)]'}`}><span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${state === 'open' && !paused ? 'bg-ok motion-safe:animate-pulse' : 'border border-current'}`} />{paused ? 'Paused' : STATE[state][0]}</span>}
      actions={messages.length > 0 && <>
        <button type="button" title="Save these messages as a log" aria-label="Save these messages as a log" onClick={save} className="fx-icon-btn"><Download aria-hidden="true" /></button>
        <button type="button" title="Reset" aria-label="Reset" onClick={() => { stop(); clear(); }} className="fx-icon-btn"><RotateCcw aria-hidden="true" /></button>
      </>}
      left={<>
        <PaneSection collapsible title="Source">
          <Tabs label="Source" value={source} onChange={setSource} disabled={running} options={[{ id: 'simulated', label: 'Simulated' }, { id: 'websocket', label: 'WebSocket' }]} />
          {source === 'simulated' ? (
            <Field label="Kind of session"><select value={profile} disabled={running} onChange={(e) => setProfile(e.target.value)} className="fx-input w-full"><option value="order-gateway">Order routing</option><option value="market-data">Market data (fast)</option><option value="drop-copy">Drop copy (uneven)</option></select></Field>
          ) : <Field label="Address" hint="A server that sends FIX messages as text"><input value={url} disabled={running} onChange={(e) => setUrl(e.target.value)} placeholder="ws://localhost:8080" className="fx-input w-full" /></Field>}
          {error && <p role="alert" className="break-words text-sm text-bad">{error}</p>}
        </PaneSection>
        <PaneSection collapsible title="Tell me about">
          <Field label="Messages slower than (ms)"><input type="number" min="0" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="Never" className="fx-input w-full" /></Field>
          <Field label="Messages that contain" hint={patternError || 'Separate choices with |. 35=3 is a reject, 39=8 a rejected order.'}><input value={pattern} onChange={(e) => setPattern(e.target.value)} placeholder="39=8" className={`fx-input w-full font-mono ${patternError ? '!border-[var(--bad)]' : ''}`} /></Field>
          <p className="text-xs text-[var(--text-muted)]">Gaps in the sequence numbers are always reported.</p>
          <Option label="With a sound" checked={sound} onChange={setSound} />
          <Option label="With a desktop notification" checked={notify} onChange={async (on) => setNotify(on && 'Notification' in window && (await Notification.requestPermission()) === 'granted')} />
        </PaneSection>
      </>}
      leftFooter={running ? (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setPaused(!paused)} className="fx-btn-secondary">{paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />} {paused ? 'Resume' : 'Pause'}</button>
          <button type="button" onClick={() => stop()} title="End the session" className="fx-btn-secondary hover:!border-bad/40 hover:!text-bad"><Square className="h-4 w-4" aria-hidden="true" /> Stop</button>
        </div>
      ) : <button type="button" onClick={start} className="fx-btn-primary w-full"><Play className="h-4 w-4" aria-hidden="true" /> Start</button>}
      leftTitle="Connection" leftWidth={300}
      right={selected && <>
        <section aria-label="Message"><Facts rows={[['Message', selected.msgName], ['Received', selected.time], ['Latency', `${selected.latency} ms`], ['Alert', selected.reasons.join(', ')]]} /></section>
        <MessageDetails text={selected.raw} />
      </>}
      rightTitle={selected && `Message ${selected.seq}`} onCloseRight={() => setSelected(null)}
    >
      {messages.length === 0 ? <EmptyState start busy={running} icon={Radio} title={running ? 'Waiting for the first message…' : 'Nothing received yet'}>{!running && 'Press Start to watch a session live.'}</EmptyState> : <>
        <Stats items={[
          { label: 'Messages', value: count(stats.count) },
          { label: 'Alerts', value: count(alerts), tone: alerts ? 'bad' : undefined, active: alertsOnly, onClick: () => setAlertsOnly(!alertsOnly), title: 'Show only these' },
          { label: 'Sequence gaps', value: count(stats.gaps), tone: stats.gaps ? 'bad' : undefined },
          { label: 'Average latency', value: `${stats.avg} ms` },
          { label: 'P95 latency', value: `${stats.p95} ms`, hint: `P99: ${stats.p99} ms`, help: '95% of the messages are faster than this, 99% are faster than the P99' },
        ]} />
        <Panel collapsible icon={Activity} title="Latency" actions={<>{legend}<button type="button" title="Show it larger" aria-label="Show the chart larger" onClick={() => setLarge(true)} className="fx-icon-btn"><Maximize2 aria-hidden="true" /></button></>}>{chart}</Panel>
        <Panel flush title="Messages" actions={<>
          <Chips label="Show" options={[{ id: 'alerts', label: 'Alerts only', count: alerts }]} value={alertsOnly ? 'alerts' : ''} onChange={() => setAlertsOnly(!alertsOnly)} />
          <select aria-label="Type of message" value={type} onChange={(e) => setType(e.target.value)} className="fx-input"><option value="">All types</option>{seenTypes.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
          <SearchBox label="Find a message" placeholder="Number, type or text" value={query} onChange={setQuery} className="w-56" />
        </>}>
          <div className="overflow-x-auto"><table className="fx-table">
            <thead><tr><th>Received</th><th>Number</th><th>Message</th><th>From</th><th className="!text-right">Latency</th><th>Alert</th></tr></thead>
            <tbody>
              {shown.length === 0 && <tr><td colSpan={6} className="!py-6 text-center text-[var(--text-muted)]">No message matches.</td></tr>}
              {shown.map((m) => (
                <tr key={m.id} onClick={() => setSelected(m)} aria-selected={selected?.id === m.id} className={`cursor-pointer ${selected?.id === m.id ? 'bg-[var(--primary-faint)]' : 'hover:bg-[var(--card-hover)]'}`}>
                  <td className="whitespace-nowrap tabular-nums text-[var(--text-muted)]">{m.time}</td><td className="tabular-nums">{m.seq}</td>
                  <td className="whitespace-nowrap"><button type="button" className="cursor-pointer text-left font-medium hover:underline">{m.msgName}</button></td><td className="whitespace-nowrap text-[var(--text-muted)]">{m.sender}</td>
                  <td className="whitespace-nowrap text-right tabular-nums">{m.latency} ms</td><td className="w-full min-w-48 text-bad">{m.reasons.join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </Panel>
      </>}
      {large && <Dialog title="Latency" subtitle={`The last ${Math.min(CHART, messages.length)} messages`} icon={Activity} size="lg" onClose={() => setLarge(false)}>{legend}{chart}</Dialog>}
      {asking && (
        <Dialog title="Still watching?" size="sm" dismissable={false} onClose={() => { setAsking(false); watch(); }}
          footer={<><button type="button" onClick={() => stop()} className="fx-btn-secondary">Stop</button><button type="button" onClick={() => { setAsking(false); watch(); }} className="fx-btn-primary">Keep watching</button></>}
        ><p className="text-sm text-[var(--text-muted)]">The feed stops by itself when nobody is watching. It stops in <strong className="tabular-nums text-[var(--foreground)]">{Math.max(0, countdown)}</strong> seconds.</p></Dialog>
      )}
    </Workspace>
  );
}
