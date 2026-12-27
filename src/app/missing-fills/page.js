'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRightLeft, Download, Network, RotateCcw, Search, Timer } from 'lucide-react';
import Chips from '@/components/Chips';
import DropArea from '@/components/DropArea';
import LogSource from '@/components/LogSource';
import Option, { Field } from '@/components/Option';
import Pager from '@/components/Pager';
import Panel from '@/components/Panel';
import SampleButton from '@/components/SampleButton';
import SearchBox from '@/components/SearchBox';
import SourceBox, { SourceSummary } from '@/components/SourceBox';
import Stats from '@/components/Stats';
import Workspace, { EmptyState, PaneSection } from '@/components/Workspace';
import { TARGET_FIELDS, detectColumns, findSessions, parseCSV, reconcile, resultsCsv } from '@/lib/missingFills';
import { readTextFile } from '@/lib/readTextFile';
import { loadRemembered, useRememberLog } from '@/lib/rememberedLog';
import { loadSharedLog, savePastedLog } from '@/lib/sharedLog';
import { isWorkspaceSharingEnabled, loadWorkspaceSession, setWorkspaceSession } from '@/lib/workspaceSession';
import FillDetails from './FillDetails';
import { PLAIN_TEXT } from '@/lib/plainText';

const SAMPLE_BLOTTER = `OrderID,ClientOrdID,ExecID,Symbol,Side,OrderQty,Price,CumQty,AvgPx,OrderStatus,ExecType
ORD_1001,CLORD_1001,EXEC_1001,AAPL,Buy,500,180.50,500,180.50,Filled,Filled
ORD_1002,CLORD_1002,EXEC_1002,MSFT,Sell,200,420.00,100,420.00,PartiallyFilled,PartiallyFilled
ORD_1003,CLORD_1003,EXEC_1003,GOOG,Buy,300,175.20,300,175.20,Filled,Filled
ORD_1004,CLORD_1004,EXEC_1004,AMZN,Buy,400,185.00,0,0,New,New`;
const SAMPLE_LOG = `8=FIX.4.4|9=145|35=8|34=2|49=SERVER|56=CLIENT|11=CLORD_1001|37=ORD_1001|17=EXEC_1001|150=2|39=2|55=AAPL|54=1|38=500|44=180.50|32=500|31=180.50|151=0|60=20260716-12:00:00|10=088|
8=FIX.4.4|9=145|35=8|34=3|49=SERVER|56=CLIENT|11=CLORD_1002|37=ORD_1002|17=EXEC_1002|150=1|39=1|55=MSFT|54=2|38=200|44=420.00|32=100|31=420.00|151=100|60=20260716-12:00:05|10=092|`;

const LABELS = {
  execId: 'Execution ID', qty: 'Quantity', price: 'Price', symbol: 'Symbol', timestamp: 'Time', lastMkt: 'Market', logicNode: 'Logic node', logicNodeTime: 'Logic node time',
};
const EXEC_TYPES = [['1', 'Partial fill (1)'], ['2', 'Fill (2)'], ['F', 'Trade (F)'], ['0', 'New (0)'], ['4', 'Canceled (4)'], ['5', 'Replaced (5)'], ['8', 'Rejected (8)']];
const STATUSES = [['1', 'Partially filled (1)'], ['2', 'Filled (2)'], ['0', 'New (0)'], ['4', 'Canceled (4)'], ['8', 'Rejected (8)']];
const DEFAULTS = {
  tolerance: 5, matchType: 'partial', fuzzy: true, orderFilter: '',
  execTypes: { 1: true, 2: true, F: true, 0: false, 4: false, 5: false, 8: false },
  ordStatuses: { 1: true, 2: true, 0: false, 4: false, 8: false },
};
// Where each setting is kept between visits.
const SAVED = {
  tolerance: ['fixify_match_tolerance', Number], matchType: ['fixify_match_type', String], fuzzy: ['fixify_allow_fuzzy', (t) => t === 'true'], orderFilter: ['fixify_filter_order_id', String],
  execTypes: ['fixify_exec_types_to_consider', JSON.parse], ordStatuses: ['fixify_ord_statuses_to_consider', JSON.parse],
};
const VIEWS = [['missing', 'Not in the blotter'], ['unmapped', 'Not in the log'], ['matched', 'Matched'], ['all', 'All']];
const TYPE = { missing: ['Not in the blotter', 'text-bad'], unmapped: ['Not in the log', 'text-warn'], matched: ['Matched', 'text-ok'] };
const count = (n) => n.toLocaleString('en-US');
const clock = (item) => (item.fix?.timestamp || item.blotter?.timestampObj)?.toISOString().slice(11, 23) || item.blotter?.timestamp || '';

const readBlotter = (text, name) => (text.trim() ? { text, name, ...parseCSV(text) } : null);

function CheckList({ title, options, values, onChange }) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1 text-xs font-medium text-[var(--text-muted)]">{title}</legend>
      {options.map(([key, label]) => (
        <label key={key} className="flex cursor-pointer items-center justify-between gap-3 text-sm">
          <span className="min-w-0 truncate" title={label}>{label}</span>
          <input type="checkbox" checked={!!values[key]} onChange={(e) => onChange({ ...values, [key]: e.target.checked })} />
        </label>
      ))}
    </fieldset>
  );
}

export default function MissingFillsPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState('file');
  const [blotter, setBlotter] = useState(null); // { text, name, headers, rows, delimiter }
  const [mappings, setMappings] = useState({});
  const [log, setLog] = useState(null); // { text, name }
  const [settings, setSettings] = useState(DEFAULTS);
  const [hidden, setHidden] = useState({}); // sessions left out, by name
  const [found, setFound] = useState(null); // { fills, results }
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState('missing');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selected, setSelected] = useState(null);

  const sessions = useMemo(() => findSessions(log?.text || ''), [log]);
  const messages = useMemo(() => (log ? log.text.split('\n').filter((l) => l.includes('8=FIX')).length : 0), [log]);
  const set = (changes) => setSettings((s) => ({ ...s, ...changes }));

  const touched = useRef({}); // what the user loaded before the saved copy was read; that must stay
  useEffect(() => {
    let active = true;
    (async () => {
      const read = (key, parse = String) => {
        try {
          const text = localStorage.getItem(key);
          return text ? parse(text) : undefined;
        } catch { return undefined; }
      };
      const session = isWorkspaceSharingEnabled() ? await loadWorkspaceSession() : null;
      const older = read('fixify_fix_raw'); // where the log was kept before it could be large
      const kept = session?.rawText ? { text: session.rawText, name: 'Loaded log' } : (await loadRemembered('missing-fills')) || (older ? { text: older, name: read('fixify_fix_name') || 'Loaded log' } : null);
      if (!active) return;
      const saved = readBlotter(read('fixify_blotter_raw') || '', read('fixify_blotter_name') || 'Blotter');
      if (!touched.current.log) setLog(kept);
      // Which sessions were left out. It used to be saved the other way round, as the ones chosen.
      const chosen = read('fixify_selected_sessions', JSON.parse);
      if (!touched.current.log) setHidden(read('fixify_fills_hidden_sessions', JSON.parse) || (chosen?.length ? Object.fromEntries(findSessions(kept?.text || '').map((s) => [s, !chosen.includes(s)])) : {}));
      if (!touched.current.blotter) setBlotter(saved);
      if (saved && !touched.current.blotter) setMappings(read('fixify_blotter_columns', JSON.parse) || detectColumns(saved.headers));
      set(Object.fromEntries(Object.entries(SAVED).map(([key, [name, parse]]) => [key, read(name, parse) ?? DEFAULTS[key]])));
      setReady(true);
    })();
    return () => { active = false; };
  }, []);

  useRememberLog('missing-fills', log, ready);
  useEffect(() => {
    if (!ready) return;
    localStorage.setItem('fixify_blotter_raw', blotter?.text || '');
    localStorage.setItem('fixify_blotter_name', blotter?.name || '');
    localStorage.setItem('fixify_blotter_columns', JSON.stringify(mappings));
    ['fixify_fix_raw', 'fixify_fix_name', 'fixify_column_mappings', 'fixify_selected_sessions'].forEach((key) => localStorage.removeItem(key));
  }, [ready, blotter, mappings]);
  useEffect(() => {
    if (ready) Object.entries(SAVED).forEach(([key, [name]]) => localStorage.setItem(name, typeof settings[key] === 'object' ? JSON.stringify(settings[key]) : String(settings[key])));
  }, [ready, settings]);
  useEffect(() => { if (ready) localStorage.setItem('fixify_fills_hidden_sessions', JSON.stringify(hidden)); }, [ready, hidden]);
  useEffect(() => {
    if (ready && log && isWorkspaceSharingEnabled()) setWorkspaceSession({ rawText: log.text, source: 'missing-fills' });
  }, [ready, log]);

  const clearResults = () => { setFound(null); setSelected(null); };
  const loadBlotter = (text, name) => {
    touched.current.blotter = true;
    const next = readBlotter(text, name);
    setBlotter(next);
    setMappings(next ? detectColumns(next.headers) : {});
    clearResults();
  };
  const loadLog = (text, name) => {
    touched.current.log = true;
    setLog(text.trim() ? { text, name } : null);
    setHidden({});
    clearResults();
  };
  const loadSample = () => { loadBlotter(SAMPLE_BLOTTER, 'Sample blotter'); loadLog(SAMPLE_LOG, 'Sample log'); };
  const reset = () => { loadBlotter('', ''); loadLog('', ''); setSettings(DEFAULTS); setQuery(''); setMode('file'); };

  const search = () => {
    setBusy(true);
    setSelected(null);
    setPage(1);
    // Let the button show that it is working before a large log takes over.
    setTimeout(() => {
      setFound(reconcile({ fixText: log.text, rows: blotter.rows, mappings, sessions: sessions.filter((s) => !hidden[s]), ...settings }));
      setBusy(false);
    }, 30);
  };

  const byType = useMemo(() => {
    const groups = { missing: [], unmapped: [], matched: [], all: found?.results || [] };
    groups.all.forEach((item) => groups[item.type].push(item));
    return groups;
  }, [found]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return byType[view];
    return byType[view].filter(({ fix, blotter: row }) => [fix?.symbol || row?.symbol, fix?.execId || row?.execId, fix?.orderId, fix?.clOrdId, row?.logicNode].some((v) => String(v || '').toLowerCase().includes(q)));
  }, [byType, view, query]);
  const perPage = pageSize === 'all' ? Math.max(1, shown.length) : pageSize;
  const pageCount = Math.max(1, Math.ceil(shown.length / perPage));
  const current = Math.min(page, pageCount);

  const show = (id) => { setView(id); setSelected(null); setPage(1); };
  const download = () => {
    const url = URL.createObjectURL(new Blob([resultsCsv(view, shown)], { type: 'text/csv;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: `fills_${view}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  // Open another tool on this order, with the log being compared here.
  const investigate = async (event, item, route) => {
    event.stopPropagation();
    localStorage.setItem('fixify_investigate_clordid', item.fix?.clOrdId || item.fix?.execId || item.blotter?.execId);
    const text = log?.text || (await loadSharedLog()).text;
    if (text) await savePastedLog(text);
    router.push(route);
  };
  const missingId = settings.matchType !== 'disabled' && !mappings.execId;

  return (
    <Workspace
      id="fills" icon={ArrowRightLeft} title="Missing Fills" description="Compare the fills in a FIX log with a blotter (a CSV or Excel export) and see what was never booked."
      actions={<>
        {!found && <SampleButton onClick={loadSample} />}
        {shown.length > 0 && <button type="button" title="Download these results as CSV" onClick={download} className="fx-btn-primary"><Download className="h-4 w-4" /> Export</button>}
        {(log || blotter) && <button type="button" title="Reset" aria-label="Reset" onClick={reset} className="fx-icon-btn"><RotateCcw aria-hidden="true" /></button>}
      </>}
      left={<>
        {blotter ? (
          <SourceSummary label="Blotter" name={blotter.name} detail={`${count(blotter.rows.length)} rows`} onChange={() => loadBlotter('', '')} />
        ) : (
          <SourceBox label="Blotter" mode={mode} onMode={setMode}>
            {mode === 'file'
              ? <DropArea label="Blotter file" title="Drop a blotter here, or click to choose one" hint=".csv, .tsv or .txt exported from Excel" extensions={['.csv', '.tsv', '.txt']} onFiles={async ([file]) => loadBlotter(await readTextFile(file), file.name)} />
              : <textarea {...PLAIN_TEXT} aria-label="Pasted blotter" placeholder="Paste the header row and the data from Excel…" onChange={(e) => loadBlotter(e.target.value, 'Pasted blotter')} className="fx-input block h-40 w-full resize-y !p-2.5" />}
          </SourceBox>
        )}
        <LogSource label="FIX log" log={log} detail={`${count(messages)} messages`} onLoad={loadLog} action="Use this log" placeholder="Paste FIX messages, one per line…" />
        {blotter && (
          <PaneSection collapsible title="Blotter columns">
            <div className="grid grid-cols-2 gap-2.5">
              {TARGET_FIELDS.map(({ key }) => (
                <Field key={key} label={LABELS[key] || key}>
                  <select value={mappings[key] || ''} onChange={(e) => { setMappings({ ...mappings, [key]: e.target.value }); clearResults(); }} className="fx-input w-full">
                    <option value="">Not used</option>
                    {blotter.headers.map((header) => <option key={header}>{header}</option>)}
                  </select>
                </Field>
              ))}
            </div>
          </PaneSection>
        )}
        <PaneSection collapsible title="How to match">
          <Field label="Execution ID (17)" hint={missingId && blotter ? 'No blotter column is chosen for it.' : undefined}>
            <select value={settings.matchType} onChange={(e) => set({ matchType: e.target.value })} className="fx-input w-full">
              <option value="partial">The same, or one contains the other</option>
              <option value="exact">Exactly the same</option>
              <option value="disabled">Do not use it</option>
            </select>
          </Field>
          <Option label="Also match by symbol, quantity, price and time" hint="For fills whose execution ID is not found" checked={settings.fuzzy} onChange={(fuzzy) => set({ fuzzy })} />
          {settings.fuzzy && (
            <Field label="Times may differ by">
              <select value={settings.tolerance} onChange={(e) => set({ tolerance: Number(e.target.value) })} className="fx-input w-full">
                {[[0, 'Nothing'], [2, '2 seconds'], [5, '5 seconds'], [30, '30 seconds'], [60, '1 minute'], [300, '5 minutes'], [-1, 'Any amount']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
          )}
        </PaneSection>
        <PaneSection collapsible title="Which messages count">
          <Field label="Only these orders" hint="OrderID (37) or ClOrdID (11), separated by commas"><input value={settings.orderFilter} onChange={(e) => set({ orderFilter: e.target.value })} placeholder="All orders" className="fx-input w-full" /></Field>
          <div className="grid grid-cols-2 gap-4">
            <CheckList title="ExecType (150)" options={EXEC_TYPES} values={settings.execTypes} onChange={(execTypes) => set({ execTypes })} />
            <CheckList title="OrdStatus (39)" options={STATUSES} values={settings.ordStatuses} onChange={(ordStatuses) => set({ ordStatuses })} />
          </div>
          {sessions.length > 1 && <CheckList title="Sessions" options={sessions.map((s) => [s, s])} values={Object.fromEntries(sessions.map((s) => [s, !hidden[s]]))} onChange={(on) => setHidden(Object.fromEntries(sessions.map((s) => [s, !on[s]])))} />}
        </PaneSection>
      </>}
      leftFooter={<button type="button" onClick={search} disabled={busy || !log || !blotter || (sessions.length > 0 && sessions.every((s) => hidden[s]))} title={!log || !blotter ? 'Add a blotter and a FIX log first' : undefined} className="fx-btn-primary w-full"><Search className="h-4 w-4" aria-hidden="true" /> {busy ? 'Searching…' : 'Find missing fills'}</button>}
      leftTitle="Blotter and log" leftWidth={360}
      right={selected && <FillDetails item={selected} />} rightTitle="Fill" onCloseRight={() => setSelected(null)}
    >
      {!found ? (
        <EmptyState start={!busy} busy={busy} icon={ArrowRightLeft} title={busy ? 'Searching…' : log && blotter ? 'Ready to search' : 'Add a blotter and a FIX log'}>
          {log && blotter ? 'Check the blotter columns on the left, then press Find missing fills.' : 'Every fill in the log is looked up in the blotter, and the other way round.'}
        </EmptyState>
      ) : <>
        <Stats items={[
          { label: 'Not in the blotter', value: count(byType.missing.length), tone: byType.missing.length ? 'bad' : undefined, active: view === 'missing', onClick: () => show('missing') },
          { label: 'Not in the log', value: count(byType.unmapped.length), tone: byType.unmapped.length ? 'warn' : undefined, active: view === 'unmapped', onClick: () => show('unmapped') },
          { label: 'Matched', value: count(byType.matched.length), active: view === 'matched', onClick: () => show('matched') },
          { label: 'Fills in the log', value: count(found.fills) },
          { label: 'Rows in the blotter', value: count(blotter?.rows.length || 0) },
        ]} />
        <Panel flush title="Results" actions={<SearchBox label="Find a fill" placeholder="Symbol, order or execution ID" value={query} onChange={(q) => { setQuery(q); setPage(1); }} />}>
          <div className="px-2.5 pb-2.5 pt-1"><Chips label="Which results" value={view} onChange={show} options={VIEWS.map(([id, label]) => ({ id, label, count: byType[id].length }))} /></div>
          <div className="overflow-x-auto">
            <table className="fx-table">
              <thead><tr><th>Result</th><th>Symbol</th><th>Execution ID</th><th className="!text-right">Quantity</th><th className="!text-right">Price</th><th>Time (UTC)</th><th><span className="sr-only">Open in</span></th></tr></thead>
              <tbody>
                {shown.length === 0 && <tr><td colSpan={7} className="!py-6 text-center text-[var(--text-muted)]">{query ? 'Nothing matches this search.' : view === 'missing' ? 'Every fill in the log is in the blotter.' : 'Nothing here.'}</td></tr>}
                {shown.slice((current - 1) * perPage, current * perPage).map((item, i) => {
                  const side = item.fix || item.blotter;
                  return (
                    <tr key={(current - 1) * perPage + i} onClick={() => setSelected(item)} aria-selected={selected === item} className={`cursor-pointer ${selected === item ? 'bg-[var(--primary-faint)]' : 'hover:bg-[var(--card-hover)]'}`}>
                      <td className={`whitespace-nowrap font-medium ${TYPE[item.type][1]}`}>{TYPE[item.type][0]}</td>
                      <td className="font-semibold">{side.symbol}</td>
                      <td><button type="button" className="cursor-pointer text-left hover:underline">{side.execId || 'No ID'}</button></td>
                      <td className="text-right tabular-nums">{side.qty}</td>
                      <td className="text-right tabular-nums">{side.price}</td>
                      <td className="whitespace-nowrap tabular-nums">{clock(item)}</td>
                      <td className="whitespace-nowrap text-right">
                        <button type="button" title="Open in Latency" aria-label="Open in Latency" onClick={(e) => investigate(e, item, '/latency')} className="fx-icon-btn"><Timer aria-hidden="true" /></button>
                        <button type="button" title="Open in Multi-Hop" aria-label="Open in Multi-Hop" onClick={(e) => investigate(e, item, '/correlation')} className="fx-icon-btn"><Network aria-hidden="true" /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {shown.length > 0 && <div className="px-2.5 pb-2.5"><Pager page={current} pageCount={pageCount} total={shown.length} noun="results" pageSize={pageSize} sizes={[10, 25, 50, 100]} onPage={setPage} onPageSize={(n) => { setPageSize(n); setPage(1); }} /></div>}
        </Panel>
      </>}
    </Workspace>
  );
}
