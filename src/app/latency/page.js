'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Download, FileText, Maximize2, RotateCcw } from 'lucide-react';
import Dialog from '@/components/Dialog';
import LogSource from '@/components/LogSource';
import MessageDetails from '@/components/MessageDetails';
import Option, { Field } from '@/components/Option';
import Pager from '@/components/Pager';
import Panel from '@/components/Panel';
import SearchBox from '@/components/SearchBox';
import Stats from '@/components/Stats';
import Tabs from '@/components/Tabs';
import Workspace, { EmptyState, PaneSection } from '@/components/Workspace';
import { analyseLatency } from '@/lib/latencyEngine';
import { loadRemembered, useRememberLog } from '@/lib/rememberedLog';
import { loadPastedLog } from '@/lib/sharedLog';
import { useStoredState } from '@/lib/useStoredState';
import { isWorkspaceSharingEnabled, loadWorkspaceSession, setWorkspaceSession } from '@/lib/workspaceSession';
import { Percentiles, Spread, Timeline, ms, percentile } from './Charts';

const MEASURES = [{ id: 'hop', label: 'Per message', title: 'From SendingTime (52) to TransactTime (60)' }, { id: 'rtt', label: 'Round trip', title: 'From an order to its reply' }];
const SPREADS = [{ id: 'spread', label: 'Spread' }, { id: 'percentiles', label: 'Percentiles' }];
const TITLES = { timeline: 'Latency timeline', spread: 'Spread', percentiles: 'Percentiles' };
const NOTHING = { messages: [], pairs: [], stats: {} };

const SAMPLE_LATENCY_LOGS = `8=FIX.4.4|9=112|35=D|49=CLIENT_DESK|56=BROKER_GATEWAY|34=1001|52=20260613-12:00:00.100120|11=ORD_9901|55=AAPL|54=1|60=20260613-12:00:00.102340|38=500|44=175.50|10=220|
8=FIX.4.4|9=145|35=8|49=BROKER_GATEWAY|56=CLIENT_DESK|34=2001|52=20260613-12:00:00.106550|37=EX_019|11=ORD_9901|17=EXEC_01|20=0|150=0|39=0|55=AAPL|54=1|38=500|60=20260613-12:00:00.104210|10=185|
8=FIX.4.4|9=112|35=D|49=CLIENT_DESK|56=BROKER_GATEWAY|34=1002|52=20260613-12:00:01.250440|11=ORD_9902|55=MSFT|54=2|60=20260613-12:00:01.254180|38=200|44=420.20|10=210|
8=FIX.4.4|9=145|35=8|49=BROKER_GATEWAY|56=CLIENT_DESK|34=2002|52=20260613-12:00:01.258900|37=EX_020|11=ORD_9902|17=EXEC_02|20=0|150=2|39=2|55=MSFT|54=2|38=200|60=20260613-12:00:01.256880|10=190|
8=FIX.4.4|9=112|35=D|49=CLIENT_DESK|56=BROKER_GATEWAY|34=1003|52=20260613-12:00:02.500210|11=ORD_9903|55=NVDA|54=1|60=20260613-12:00:02.508540|38=1000|44=125.00|10=205|
8=FIX.4.4|9=145|35=8|49=BROKER_GATEWAY|56=CLIENT_DESK|34=2003|52=20260613-12:00:02.515900|37=EX_021|11=ORD_9903|17=EXEC_03|20=0|150=0|39=0|55=NVDA|54=1|38=1000|60=20260613-12:00:02.511300|10=195|
8=FIX.4.4|9=112|35=D|49=CLIENT_DESK|56=BROKER_GATEWAY|34=1004|52=20260613-12:00:04.110500|11=ORD_9904|55=TSLA|54=1|60=20260613-12:00:04.112150|38=100|44=180.10|10=200|
8=FIX.4.4|9=145|35=8|49=BROKER_GATEWAY|56=CLIENT_DESK|34=2004|52=20260613-12:00:04.118200|37=EX_022|11=ORD_9904|17=EXEC_04|20=0|150=0|39=0|55=TSLA|54=1|38=100|60=20260613-12:00:04.115890|10=180|
8=FIX.4.4|9=112|35=D|49=CLIENT_DESK|56=BROKER_GATEWAY|34=1005|52=20260613-12:00:06.880150|11=ORD_9905|55=GOOGL|54=2|60=20260613-12:00:06.885600|38=150|44=170.80|10=205|
8=FIX.4.4|9=145|35=8|49=BROKER_GATEWAY|56=CLIENT_DESK|34=2005|52=20260613-12:00:06.892400|37=EX_023|11=ORD_9905|17=EXEC_05|20=0|150=2|39=2|55=GOOGL|54=2|38=150|60=20260613-12:00:06.889330|10=185|
8=FIX.4.4|9=112|35=D|49=CLIENT_DESK|56=BROKER_GATEWAY|34=1006|52=20260613-12:00:09.115200|11=ORD_9906|55=MSFT|54=1|60=20260613-12:00:09.119100|38=300|44=421.00|10=200|
8=FIX.4.4|9=145|35=8|49=BROKER_GATEWAY|56=CLIENT_DESK|34=2006|52=20260613-12:00:09.123500|37=EX_024|11=ORD_9906|17=EXEC_06|20=0|150=0|39=0|55=MSFT|54=1|38=300|60=20260613-12:00:09.121000|10=180|`;

export default function LatencyPage() {
  const [log, setLog] = useState(null); // { text, name }
  const [result, setResult] = useState(NOTHING);
  const [loading, setLoading] = useState(false);
  const [restored, setRestored] = useState(false);
  const [measure, setMeasure] = useStoredState('fixify-latency-measure', 'hop');
  const [shape, setShape] = useStoredState('fixify-latency-shape', 'spread');
  const [scale, setScale] = useStoredState('fixify-latency-limit', '100');
  const [hideSlow, setHideSlow] = useState(false);
  const [query, setQuery] = useState('');
  const [zoom, setZoom] = useState(null); // { start, end }
  const [large, setLarge] = useState(null);
  const [selected, setSelected] = useState(null);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(25);
  const { messages, pairs, stats } = result;
  useRememberLog('latency', log, restored);
  useEffect(() => setZoom(null), [result, measure]);
  useEffect(() => setPage(1), [result, measure, query, scale, hideSlow]);

  const load = useCallback((text, name) => {
    if (!text.trim()) return;
    setLog({ text, name });
    setSelected(null);
    setLoading(true);
    if (isWorkspaceSharingEnabled()) setWorkspaceSession({ rawText: text, source: 'latency' });
    const show = (next) => { setResult(next); setLoading(false); };
    // Off the main thread, so a large log does not freeze the page.
    const worker = new Worker(new URL('../../lib/latency.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => { show(e.data); worker.terminate(); };
    worker.onerror = (e) => { console.error('The worker failed, so the page measures the log itself', e); worker.terminate(); show(analyseLatency(text)); };
    worker.postMessage(text);
  }, []);

  // An order sent here by another tool, then the shared session, then the log this page had last time.
  useEffect(() => {
    let active = true;
    const open = (text, name = 'Loaded log') => { if (!active || !text?.trim()) return false; load(text, name); return true; };
    (async () => {
      const order = localStorage.getItem('fixify_investigate_clordid');
      if (order) {
        setQuery(order);
        localStorage.removeItem('fixify_investigate_clordid');
        if (open((await loadPastedLog()).text)) return;
      }
      if (isWorkspaceSharingEnabled() && open((await loadWorkspaceSession())?.rawText)) return;
      const kept = await loadRemembered('latency');
      open(kept?.text, kept?.name);
    })().finally(() => active && setRestored(true));
    return () => { active = false; };
  }, [load]);

  const hop = measure === 'hop';
  const points = useMemo(() => (hop
    ? messages.filter((m) => m.hopLatency !== null).map((m) => ({ value: m.hopLatency, type: m.msgType, id: m.id, lines: [`${m.msgTypeName} #${m.seqNum}`, `52: ${m.parsedSend.formattedTime}`, `60: ${m.parsedTransact.formattedTime}`] }))
    : pairs.map((p) => ({ value: p.rttMicroseconds, reply: p, lines: [`Order ${p.clOrdId}`, p.symbol, `#${p.requestSeq} to #${p.responseSeq}`] }))), [hop, messages, pairs]);
  const limit = useMemo(() => percentile(Float64Array.from(points, (p) => p.value).sort(), Number(scale)), [points, scale]);
  const values = useMemo(() => (zoom ? points.slice(zoom.start, zoom.end + 1) : points).map((p) => p.value), [points, zoom]);
  const rows = useMemo(() => {
    const word = query.trim().toLowerCase();
    return messages.filter((m) => {
      const value = hop ? m.hopLatency : m.rttMicroseconds;
      return (!word || m.seqNum.includes(word) || m.msgTypeName.toLowerCase().includes(word) || m.clOrdId?.toLowerCase().includes(word)) && !(hideSlow && value != null && value > limit);
    });
  }, [messages, query, hideSlow, hop, limit]);
  const open = (point) => setSelected(messages.find((m) => (point.id ? m.id === point.id : m.clOrdId === point.reply.clOrdId && m.seqNum === point.reply.responseSeq && m.rttMicroseconds === point.value)) || null);

  const exportCSV = () => {
    const headers = [
      "Sequence",
      "Msg Type",
      "Msg Name",
      "ClOrdID",
      "Sender",
      "Target",
      "SendingTime (52)",
      "TransactTime (60)",
      "Hop Latency (ms)",
      "RTT Duration (ms)"
    ];
    
    const rows = messages.map(m => [
      `#${m.seqNum}`,
      m.msgType,
      m.msgTypeName,
      m.clOrdId || "",
      m.sender || "",
      m.target || "",
      m.parsedSend ? m.parsedSend.formattedTime : "",
      m.parsedTransact ? m.parsedTransact.formattedTime : "",
      m.hopLatency !== null ? (m.hopLatency / 1000).toFixed(3) : "",
      m.rttMicroseconds !== undefined ? (m.rttMicroseconds / 1000).toFixed(3) : ""
    ]);

    const csvContent = [
      headers.join(","),
      ...rows.map(row => row.map(val => `"${val.replace(/"/g, '""')}"`).join(","))
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `fixify_latency_report_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const pageSize = size === 'all' ? Math.max(1, rows.length) : size;
  const reset = () => { setLog(null); setResult(NOTHING); setSelected(null); setQuery(''); };
  const chart = (id) => (id === 'timeline' ? <Timeline points={points} limit={limit} zoom={zoom} onZoom={setZoom} onOpen={(p) => { setLarge(null); open(p); }} /> : id === 'spread' ? <Spread values={values} /> : <Percentiles values={values} />);
  const enlarge = (id) => <button type="button" onClick={() => setLarge(id)} className="fx-icon-btn" title={`Expand ${TITLES[id].toLowerCase()}`} aria-label={`Expand ${TITLES[id].toLowerCase()}`}><Maximize2 aria-hidden="true" /></button>;
  const time = (t) => (t ? t.formattedTime : '');

  return (
    <Workspace
      id="latency" icon={Activity} title="Latency Dashboard" description="How long each message and each order's round trip took, and which were slow."
      actions={log && <>
        <button type="button" title="Download as CSV" aria-label="Download as CSV" onClick={exportCSV} className="fx-icon-btn" disabled={loading || !messages.length}><Download aria-hidden="true" /></button>
        <button type="button" title="Reset" aria-label="Reset" onClick={reset} className="fx-icon-btn" disabled={loading}><RotateCcw aria-hidden="true" /></button>
      </>}
      left={<>
        <LogSource log={log} detail={`${(stats.totalMessages || 0).toLocaleString('en-US')} messages`} onLoad={load} sample={SAMPLE_LATENCY_LOGS} busy={loading} placeholder="Paste FIX messages with SendingTime (52) and TransactTime (60)…" />
        {messages.length > 0 && (
          <PaneSection collapsible title="What to measure">
            <Tabs label="Measure" options={MEASURES} value={measure} onChange={setMeasure} />
            <p className="text-xs text-[var(--text-muted)]">{MEASURES.find((m) => m.id === measure)?.title}</p>
            <Field label="Slow means slower than">
              <select value={scale} onChange={(e) => setScale(e.target.value)} className="fx-input w-full"><option value="100">Nothing: show all in full</option><option value="99">99% of them</option><option value="95">95% of them</option><option value="90">90% of them</option></select>
            </Field>
            <Option label="Leave slow ones out of the list" checked={hideSlow} onChange={setHideSlow} disabled={scale === '100'} />
          </PaneSection>
        )}
      </>}
      leftTitle="Log and settings" leftWidth={310}
      right={selected && <MessageDetails text={selected.content} />} rightTitle={selected && `${selected.msgTypeName} #${selected.seqNum}`} onCloseRight={() => setSelected(null)}
    >
      {!log && <EmptyState icon={Activity} title="Load a log to measure it" onExample={() => load(SAMPLE_LATENCY_LOGS, 'Sample log')}>You get the delay of every message, the round trip of every order, and charts that show the slow ones.</EmptyState>}
      {log && loading && messages.length === 0 && <EmptyState busy title="Measuring the log…" />}
      {log && !loading && messages.length === 0 && <EmptyState icon={Activity} title="No FIX messages were found">Choose Change to load a different log.</EmptyState>}
      {messages.length > 0 && <>
        <Stats items={[
          { label: 'Messages', value: stats.totalMessages.toLocaleString('en-US') },
          { label: 'Average per message', value: stats.hasLatency ? ms(stats.avgHopLatency) : 'None', hint: 'From SendingTime (52) to TransactTime (60)' },
          { label: 'Orders with a reply', value: stats.totalRttPairs.toLocaleString('en-US') },
          { label: 'Average round trip', value: stats.totalRttPairs ? ms(stats.avgRtt) : 'None', hint: 'From an order to its reply' },
        ]} />
        <div className="grid grid-cols-1 gap-2 xl:grid-cols-[3fr_2fr]">
          <Panel title={TITLES.timeline} actions={enlarge('timeline')}>{chart('timeline')}</Panel>
          <Panel title="Distribution" actions={<><Tabs label="Distribution" options={SPREADS} value={shape} onChange={setShape} />{enlarge(shape)}</>}>{chart(shape)}</Panel>
        </div>
        <Panel flush icon={FileText} title={`Messages (${rows.length.toLocaleString('en-US')})`} actions={<SearchBox label="Find messages" placeholder="Number, type or ClOrdID" value={query} onChange={setQuery} />}>
          <div className="overflow-x-auto"><table className="fx-table">
            <thead><tr><th>Number</th><th>Message</th><th>ClOrdID (11)</th><th>Sent (52)</th><th>Done (60)</th><th className="!text-right">Per message</th><th className="!text-right">Round trip</th></tr></thead>
            <tbody>
              {rows.slice((page - 1) * pageSize, page * pageSize).map((m) => (
                <tr key={m.id} onClick={() => setSelected(m)} aria-selected={selected?.id === m.id} className={`cursor-pointer ${selected?.id === m.id ? 'bg-[var(--primary-faint)]' : 'hover:bg-[var(--card-hover)]'}`}>
                  <td>{m.seqNum}</td><td className="whitespace-nowrap"><button type="button" className="cursor-pointer font-medium text-[var(--foreground)] hover:underline">{m.msgTypeName}</button></td><td className="max-w-40 truncate" title={m.clOrdId}>{m.clOrdId}</td><td>{time(m.parsedSend)}</td><td>{time(m.parsedTransact)}</td>
                  <td className="whitespace-nowrap text-right font-semibold text-[var(--foreground)]">{m.hopLatency !== null && ms(m.hopLatency)}</td><td className="whitespace-nowrap text-right font-semibold text-[var(--foreground)]">{m.rttMicroseconds !== undefined && ms(m.rttMicroseconds)}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={7} className="!py-6 text-center">No messages match.</td></tr>}
            </tbody>
          </table></div>
          {rows.length > 0 && <div className="border-t border-[var(--border)] px-3 pb-2.5"><Pager page={page} pageCount={Math.ceil(rows.length / pageSize)} total={rows.length} noun="messages" pageSize={size} sizes={[10, 25, 50, 100]} onPage={setPage} onPageSize={(n) => { setSize(n); setPage(1); }} /></div>}
        </Panel>
      </>}
      {large && <Dialog title={TITLES[large]} icon={Activity} size="lg" onClose={() => setLarge(null)} actions={<Tabs label="Measure" options={MEASURES} value={measure} onChange={setMeasure} />}>{chart(large)}</Dialog>}
    </Workspace>
  );
}
