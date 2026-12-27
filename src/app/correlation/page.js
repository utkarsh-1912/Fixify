'use client';

import { useDeferredValue, useEffect, useMemo, useState, useRef } from 'react';
import { ArrowDown, ArrowUp, Link2, Network, RotateCcw, Tag } from 'lucide-react';
import Chips from '@/components/Chips';
import Dialog from '@/components/Dialog';
import LogSource from '@/components/LogSource';
import MessageDetails from '@/components/MessageDetails';
import { Field } from '@/components/Option';
import Panel from '@/components/Panel';
import RowPager from '@/components/RowPager';
import SearchBox from '@/components/SearchBox';
import Stats from '@/components/Stats';
import Workspace, { EmptyState, PaneSection } from '@/components/Workspace';
import { SLOW_MS, discoverConnections, searchChains, traceOrders } from '@/lib/hopTracer';
import { loadRemembered, useRememberLog } from '@/lib/rememberedLog';
import { loadPastedLog } from '@/lib/sharedLog';
import { isWorkspaceSharingEnabled, loadWorkspaceSession, setWorkspaceSession } from '@/lib/workspaceSession';
import LinkDialog from './LinkDialog';
import OrderTrace, { chainStatus } from './OrderTrace';

const SAMPLE_LOG = 
`// Hop 1: Inbound Client Gateway (CLIENT_ABC <-> GW_LAYER)
2026-06-23 10:00:00.120 [GATEWAY] IN: 8=FIX.4.4|9=115|35=D|34=101|49=CLIENT_ABC|56=GW_LAYER|52=20260623-10:00:00.120|11=CLORD_9912A|55=MSFT|54=1|38=500|44=430.50|40=2|10=050|
2026-06-23 10:00:00.160 [GATEWAY] OUT: 8=FIX.4.4|9=142|35=8|34=102|49=GW_LAYER|56=CLIENT_ABC|52=20260623-10:00:00.160|37=ORD_8892|11=CLORD_9912A|17=EXEC_01A|20=0|150=0|39=0|55=MSFT|54=1|38=500|32=0|31=0.00|10=220|

// Hop 2: Order Management Router (GW_LAYER <-> OMS_CORE)
2026-06-23 10:00:00.124 [OMS] IN: 8=FIX.4.4|9=122|35=D|34=201|49=GW_LAYER|56=OMS_CORE|52=20260623-10:00:00.124|11=OMS_REQ_881|41=CLORD_9912A|55=MSFT|54=1|38=500|44=430.50|10=185|
2026-06-23 10:00:00.155 [OMS] OUT: 8=FIX.4.4|9=145|35=8|34=202|49=OMS_CORE|56=GW_LAYER|52=20260623-10:00:00.155|37=ORD_8892|11=OMS_REQ_881|17=EXEC_01A|20=0|150=0|39=0|55=MSFT|54=1|38=500|10=210|

// Hop 3: Exchange Gateway Link (OMS_CORE <-> EXCH_GATEWAY)
2026-06-23 10:00:00.128 [EXCH] OUT: 8=FIX.4.4|9=118|35=D|34=501|49=OMS_CORE|56=EXCH_GATEWAY|52=20260623-10:00:00.128|11=OMS_REQ_881|55=MSFT|54=1|38=500|44=430.50|10=140|
2026-06-23 10:00:00.148 [EXCH] IN: 8=FIX.4.4|9=138|35=8|34=502|49=EXCH_GATEWAY|56=OMS_CORE|52=20260623-10:00:00.148|37=ORD_8892|11=OMS_REQ_881|17=EXEC_01A|20=0|150=0|39=0|55=MSFT|54=1|10=195|`;

const FILTERS = [['all', 'All', () => true], ['slow', 'Slow', (c) => c.hasBottleneck], ['incomplete', 'Incomplete', (c) => !c.isComplete]];
const count = (n) => n.toLocaleString('en-US');

export default function MultiHopPage() {
  const [ready, setReady] = useState(false);
  const [log, setLog] = useState(null); // { text, name }
  const [connections, setConnections] = useState([]); // hops: { key, sender, target, name, order, enabled }
  const [links, setLinks] = useState([]); // made by hand: { idA, idB, field }
  const [slowMs, setSlowMs] = useState(SLOW_MS);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [message, setMessage] = useState(null);
  const [linking, setLinking] = useState(false);
  const touched = useRef(false); // a log loaded before the saved one was read must stay

  useEffect(() => {
    let active = true;
    (async () => {
      const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
      const order = localStorage.getItem('fixify_investigate_clordid'); // another tool sent this order, with its log
      const session = isWorkspaceSharingEnabled() ? await loadWorkspaceSession() : null;
      const kept = session?.rawText || order ? null : await loadRemembered('correlation');
      const text = session?.rawText || kept?.text || (!order && localStorage.getItem('fixify-correlation-raw-logs')) || (await loadPastedLog()).text;
      if (!active) return;
      const savedLinks = order ? [] : read('fixify-correlation-manual-links') || [];
      if (text?.trim() && !touched.current) {
        setLog({ text, name: kept?.name || 'Loaded log' });
        setConnections(discoverConnections(text, read('fixify-correlation-connections-config') || []));
        setLinks(savedLinks);
      }
      setSlowMs(Number(localStorage.getItem('fixify-correlation-slow-ms')) || SLOW_MS);
      if (order) {
        setQuery(order);
        localStorage.removeItem('fixify_investigate_clordid');
      }
      localStorage.removeItem('fixify-correlation-raw-logs'); // the log now has a place without a size limit
      setReady(true);
    })();
    return () => { active = false; };
  }, []);

  useRememberLog('correlation', log, ready);
  useEffect(() => {
    if (!ready) return;
    localStorage.setItem('fixify-correlation-connections-config', JSON.stringify(connections));
    localStorage.setItem('fixify-correlation-manual-links', JSON.stringify(links));
    localStorage.setItem('fixify-correlation-slow-ms', String(slowMs));
  }, [ready, connections, links, slowMs]);
  useEffect(() => {
    if (ready && log && isWorkspaceSharingEnabled()) setWorkspaceSession({ rawText: log.text, source: 'correlation' });
  }, [ready, log]);

  const load = (text, name) => {
    touched.current = true;
    const next = text.trim() ? { text, name } : null;
    setLog(next);
    setConnections((prev) => (next ? discoverConnections(text, prev) : []));
    setLinks([]); // links point at messages of the log before
    setSelectedId(null);
    setMessage(null);
    setQuery('');
    setFilter('all');
  };
  const change = (index, changes) => setConnections((prev) => prev.map((c, i) => (i === index ? { ...c, ...changes } : c)));
  const move = (index, step) => setConnections((prev) => {
    const next = [...prev];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    return next.map((c, i) => ({ ...c, order: i + 1 }));
  });

  const { correlationChains: chains, allParsedMessages: messages } = useMemo(() => traceOrders(log?.text || '', connections, links, slowMs), [log, connections, links, slowMs]);
  const total = useMemo(() => (log ? log.text.split('\n').filter((l) => l.includes('8=FIX')).length : 0), [log]);
  const search = useDeferredValue(query);
  const shown = useMemo(() => searchChains(chains.filter(FILTERS.find(([id]) => id === filter)[2]), search), [chains, filter, search]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map(([id, , test]) => [id, chains.filter(test).length])), [chains]);
  const slowest = useMemo(() => chains.reduce((max, c) => c.latencies.reduce((m, l) => Math.max(m, l.delay ?? 0), max), 0), [chains]);
  const selected = chains.find((c) => c.id === selectedId);
  const hops = connections.filter((c) => c.enabled);

  return (
    <Workspace
      id="correlation" icon={Network} title="Multi-Hop Tracker" description="Follow each order from system to system in one log, and see where it waited or got lost."
      actions={log && <>
        <button type="button" title="Link two messages by hand" onClick={() => setLinking(true)} className="fx-btn-secondary"><Link2 className="h-4 w-4" /> Link by hand{links.length > 0 && ` (${links.length})`}</button>
        <button type="button" title="Reset" aria-label="Reset" onClick={() => load('', '')} className="fx-icon-btn"><RotateCcw aria-hidden="true" /></button>
      </>}
      left={<>
        <LogSource log={log} detail={`${count(total)} messages`} onLoad={load} sample={SAMPLE_LOG} action="Trace orders" placeholder="Paste one log with the messages of every hop…" extensions={['.log', '.txt', '.fix', '.csv', '.logx']} />
        {log && (
          <PaneSection collapsible title="Hops">
            {connections.length === 0 && <p className="text-xs text-[var(--text-muted)]">No message in this log names a sender (49) and a target (56).</p>}
            <ol className="space-y-3">
              {connections.map((c, i) => (
                <li key={c.key} className="space-y-1">
                  <div className="flex items-center gap-1.5">
                    <input type="checkbox" checked={c.enabled} aria-label={`Follow ${c.sender} and ${c.target}`} onChange={() => change(i, { enabled: !c.enabled })} />
                    <input value={c.name} disabled={!c.enabled} aria-label={`Name for ${c.key}`} onChange={(e) => change(i, { name: e.target.value })} className="fx-input min-w-0 flex-1 disabled:opacity-50" />
                    <button type="button" title="Move up" aria-label={`Move ${c.name} up`} disabled={i === 0} onClick={() => move(i, -1)} className="fx-icon-btn"><ArrowUp aria-hidden="true" /></button>
                    <button type="button" title="Move down" aria-label={`Move ${c.name} down`} disabled={i === connections.length - 1} onClick={() => move(i, 1)} className="fx-icon-btn"><ArrowDown aria-hidden="true" /></button>
                  </div>
                  <p className="break-all text-xs text-[var(--text-muted)]">{c.sender} and {c.target}</p>
                </li>
              ))}
            </ol>
            {connections.length > 1 && <Field label="A hop is slow after (ms)"><input type="number" min="0" step="any" value={slowMs} onChange={(e) => setSlowMs(Math.max(0, Number(e.target.value)))} className="fx-input w-full" /></Field>}
          </PaneSection>
        )}
      </>}
      leftTitle="Log and hops"
      right={selected && <OrderTrace chain={selected} links={links} messages={messages} slowMs={slowMs} onMessage={setMessage} />} rightTitle="Order" onCloseRight={() => setSelectedId(null)}
    >
      {!log ? (
        <EmptyState icon={Network} title="Load a log to trace orders" onExample={() => load(SAMPLE_LOG, 'Sample log')}>Each order is followed across every hop, with the delay between them.</EmptyState>
      ) : <>
        <Stats items={[
          { label: 'Orders', value: count(chains.length), active: filter === 'all', onClick: () => setFilter('all') },
          { label: 'Slow', value: count(counts.slow), tone: counts.slow ? 'bad' : undefined, active: filter === 'slow', onClick: () => setFilter('slow') },
          { label: 'Incomplete', value: count(counts.incomplete), tone: counts.incomplete ? 'warn' : undefined, active: filter === 'incomplete', onClick: () => setFilter('incomplete') },
          { label: 'Longest wait between hops', value: hops.length > 1 ? `${slowest} ms` : 'One hop only' },
        ]} />
        <Panel flush title="Orders" actions={<SearchBox label="Find an order" placeholder="Order, symbol or any text" value={query} onChange={setQuery} />}>
          <div className="px-2.5 pb-2.5 pt-1"><Chips label="Which orders" value={filter} onChange={setFilter} options={FILTERS.map(([id, label]) => ({ id, label, count: counts[id] }))} /></div>
          <div className="overflow-x-auto">
            <table className="fx-table">
              <thead><tr><th>Order</th><th>Symbol</th>{hops.slice(1).map((h) => <th key={h.key} className="!text-right" title={`Wait before ${h.name}`}>To {h.name}</th>)}<th className="!text-right">Round trip</th><th>Status</th></tr></thead>
              <tbody>
                {shown.length === 0 && <tr><td colSpan={hops.length + 3} className="!py-6 text-center text-[var(--text-muted)]">{chains.length ? 'No order matches.' : 'No orders found in this log.'}</td></tr>}
                <RowPager items={shown} pageSize={200} colSpan={hops.length + 3}>{(c) => {
                  const [status, tone] = chainStatus(c);
                  return (
                    <tr key={c.id} aria-selected={c.id === selectedId} onClick={() => setSelectedId(c.id === selectedId ? null : c.id)} className={`cursor-pointer ${c.id === selectedId ? 'bg-[var(--primary-faint)]' : 'hover:bg-[var(--card-hover)]'}`}>
                      <td className="font-semibold"><button type="button" className="cursor-pointer text-left hover:underline">{c.clOrdID}</button></td>
                      <td>{c.symbol}</td>
                      {c.latencies.map((l) => <td key={l.toHop} className={`text-right tabular-nums ${l.delay > slowMs ? 'font-semibold text-bad' : ''}`}>{l.delay === null ? '' : `${l.delay} ms`}</td>)}
                      <td className="text-right tabular-nums">{c.totalRtt === null ? '' : `${c.totalRtt} ms`}</td>
                      <td className={`font-medium ${tone}`}>{status}</td>
                    </tr>
                  );
                }}</RowPager>
              </tbody>
            </table>
          </div>
        </Panel>
      </>}
      {message && <Dialog title={`${message.msgTypeName} (${message.msgType})`} subtitle={`${message.sender} to ${message.target}`} icon={Tag} onClose={() => setMessage(null)}><MessageDetails text={message.raw} /></Dialog>}
      {linking && <LinkDialog messages={messages} links={links} onChange={setLinks} onClose={() => setLinking(false)} />}
    </Workspace>
  );
}
