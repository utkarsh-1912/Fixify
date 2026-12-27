'use client';

import { loadRemembered, useRememberLog } from '@/lib/rememberedLog';
import { useEffect, useMemo, useState } from 'react';
import { ClipboardList, Download, RotateCcw, Search } from 'lucide-react';
import LogSource from '@/components/LogSource';
import MessageDetails from '@/components/MessageDetails';
import Panel from '@/components/Panel';
import RowPager from '@/components/RowPager';
import Stats from '@/components/Stats';
import Tabs from '@/components/Tabs';
import Workspace, { EmptyState, PaneSection } from '@/components/Workspace';
import { messageName, toWire } from '@/lib/fixFileDiff';
import { ordersCsv, readLog, sampleSessionLog, sentAt } from '@/lib/sessionBook';

const VIEWS = [{ id: 'orders', label: 'Orders' }, { id: 'sessions', label: 'Sessions' }];
const SAMPLE = sampleSessionLog();
const count = (n) => n.toLocaleString('en-US');
const plural = (n, word) => `${count(n)} ${word}${n === 1 ? '' : 's'}`;
const amount = (n) => (n === null ? '' : n.toLocaleString('en-US', { maximumFractionDigits: 6 }));
const time = (t) => (t === null ? '' : new Date(t).toISOString().slice(11, 23));
const TONE = { bad: 'text-bad', warn: 'text-warn', info: 'text-[var(--text-muted)]' };
const FILTERS = [
  ['all', 'All', () => true],
  ['problems', 'With problems', (o) => o.issues.length > 0],
  ['open', 'Open', (o) => o.state === 'open'],
  ['unanswered', 'No answer', (o) => o.state === 'unanswered'],
  ['rejected', 'Rejected', (o) => o.state === 'rejected'],
];

/** How much of the order was filled. */
function Filled({ order }) {
  const part = order.qty ? Math.min(1, order.filled / order.qty) : 0;
  return (
    <span className="flex items-center justify-end gap-2 tabular-nums">
      {amount(order.filled)}
      <span className="h-1.5 w-12 shrink-0 overflow-hidden rounded-full bg-[var(--shade-5)]" aria-hidden="true"><span className="block h-full rounded-full bg-[var(--primary)]" style={{ width: `${part * 100}%` }} /></span>
    </span>
  );
}

function Messages({ items, selected, onSelect }) {
  return (
    <ol className="space-y-1">
      <RowPager items={items} pageSize={100}>
        {(m) => (
          <li key={m.lineNumber}>
            <button type="button" aria-pressed={selected === m} onClick={() => onSelect(selected === m ? null : m)} className={`flex w-full cursor-pointer items-baseline justify-between gap-3 rounded-lg border px-3 py-1.5 text-left text-xs ${selected === m ? 'border-[var(--primary)]' : 'border-transparent hover:bg-[var(--card-hover)]'}`}>
              <span className="min-w-0"><span className="block truncate font-medium">{messageName(m)}</span><span className="text-[var(--text-muted)]">{m.tags[49]} to {m.tags[56]}, line {count(m.lineNumber)}</span></span>
              <span className="shrink-0 font-mono text-[var(--text-muted)]">{time(sentAt(m))}</span>
            </button>
          </li>
        )}
      </RowPager>
    </ol>
  );
}

function OrderDetails({ order }) {
  const [message, setMessage] = useState(null);
  return (
    <>
      <section aria-label="Order" className="space-y-2">
        <p className="break-all text-base font-semibold">{order.id}</p>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
          {[['Status', order.status], ['Broker order', order.brokerId], ['Client', order.client], ['Broker', order.broker], ['Ordered', amount(order.qty)], ['Filled', `${amount(order.filled)} in ${plural(order.fills, 'fill')}`], ['Still open', amount(order.leaves)], ['Average price', amount(order.avgPx)]].filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="min-w-0"><dt className="text-[var(--text-muted)]">{k}</dt><dd className="truncate font-medium" title={String(v)}>{v}</dd></div>
          ))}
        </dl>
      </section>
      {order.issues.length > 0 && (
        <PaneSection title="Problems">
          <ul className="space-y-1.5 text-sm">{order.issues.map((i, n) => <li key={n} className="break-words text-bad">{i.text}</li>)}</ul>
        </PaneSection>
      )}
      <PaneSection title={plural(order.messages.length, 'message')}><Messages items={order.messages} selected={message} onSelect={setMessage} /></PaneSection>
      {message && <MessageDetails text={toWire(message)} delimiter={'\x01'} />}
    </>
  );
}

function Orders({ orders, filter, onFilter, selected, onSelect }) {
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const passes = FILTERS.find(([key]) => key === filter)[2];
    return orders.filter((o) => passes(o) && (!q || [o.id, o.brokerId, o.symbol, o.client, o.broker, o.side, o.status].some((v) => v?.toLowerCase().includes(q))));
  }, [orders, filter, query]);
  return (
    <Panel flush title={`Orders (${count(shown.length)})`} actions={<label className="relative block"><Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" /><input type="search" aria-label="Find an order" placeholder="Order, symbol, party or status" value={query} onChange={(e) => setQuery(e.target.value)} className="fx-input w-64 !pl-9" /></label>}>
      <div className="flex flex-wrap gap-1.5 px-3.5 pb-2.5 pt-1">
        {FILTERS.map(([key, label, test]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => onFilter(key)} className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium ${filter === key ? 'border-[var(--primary)] bg-[var(--primary-faint)]' : 'border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--card-hover)]'}`}>{label} <span className="tabular-nums">{count(orders.filter(test).length)}</span></button>)}
      </div>
      <div className="overflow-x-auto">
        <table className="fx-table">
          <thead><tr><th>Order</th><th>Symbol</th><th>Side</th><th className="!text-right">Quantity</th><th className="!text-right">Filled</th><th className="!text-right">Average price</th><th>Status</th><th>Last message</th><th>Problems</th></tr></thead>
          <tbody>
            <RowPager items={shown} pageSize={200} colSpan={9}>
              {(o) => (
                <tr key={o.key} onClick={() => onSelect(o)} className={`cursor-pointer ${selected === o ? 'bg-[var(--primary-faint)]' : ''}`}>
                  <td><button type="button" aria-pressed={selected === o} className="block max-w-48 cursor-pointer truncate font-mono font-semibold" title={o.id}>{o.id}</button></td>
                  <td>{o.symbol}</td>
                  <td>{o.side}</td>
                  <td className="text-right tabular-nums">{amount(o.qty)}</td>
                  <td><Filled order={o} /></td>
                  <td className="text-right tabular-nums">{amount(o.avgPx)}</td>
                  <td className={o.state === 'rejected' || o.state === 'unanswered' ? 'text-bad' : ''}>{o.status}</td>
                  <td className="font-mono">{time(o.last)}</td>
                  <td>{o.issues.length > 0 && <span className="block max-w-80 truncate text-bad" title={o.issues.map((i) => i.text).join('\n')}>{o.issues[0].text}{o.issues.length > 1 && ` (+${o.issues.length - 1})`}</span>}</td>
                </tr>
              )}
            </RowPager>
            {shown.length === 0 && <tr><td colSpan={9} className="py-6 text-center text-[var(--text-muted)]">No order matches.</td></tr>}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function Session({ session, selected, onSelect }) {
  const [all, setAll] = useState(false);
  const events = all ? session.events : session.events.filter((e) => e.severity !== 'info');
  return (
    <Panel collapsible title={session.key} actions={<label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-muted)]"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show logons and gap fills</label>}>
      <dl className="flex flex-wrap gap-x-6 gap-y-1 pb-2 text-xs">
        {[['From', session.first !== null && `${time(session.first)} to ${time(session.last)}`], ['Heartbeat', session.heartbeat && `every ${session.heartbeat} s`], ...session.sides.map((s) => [s.name, `${plural(s.count, 'message')}${s.missing ? `, ${count(s.missing)} missing` : ''}`])].filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="flex gap-1.5"><dt className="text-[var(--text-muted)]">{k}</dt><dd className="font-medium">{v}</dd></div>
        ))}
      </dl>
      {events.length === 0 ? <p className="text-sm text-[var(--text-muted)]">No gaps, resends, silent periods or rejects.</p> : (
        <ol className="divide-y divide-[var(--border)] text-sm">
          <RowPager items={events} pageSize={200}>
            {(e, i) => (
              <li key={i}>
                <button type="button" aria-pressed={selected === e} onClick={() => onSelect(e)} className={`flex w-full cursor-pointer items-baseline gap-3 rounded-md px-2 py-1.5 text-left hover:bg-[var(--card-hover)] ${selected === e ? 'bg-[var(--primary-faint)]' : ''}`}>
                  <span className="w-24 shrink-0 font-mono text-xs text-[var(--text-muted)]">{time(e.time)}</span>
                  <span className={`min-w-0 flex-1 break-words ${TONE[e.severity]}`}>{e.text}</span>
                  <span className="hidden shrink-0 text-xs text-[var(--text-muted)] sm:block">line {count(e.message.lineNumber)}</span>
                </button>
              </li>
            )}
          </RowPager>
        </ol>
      )}
    </Panel>
  );
}

export default function OrdersPage() {
  const [log, setLog] = useState(null);
  const [restored, setRestored] = useState(false);
  useRememberLog('orders', log, restored);
  useEffect(() => {
    let active = true;
    loadRemembered('orders').then((kept) => {
      if (!active) return;
      if (kept) setLog((current) => current || kept);
      setRestored(true);
    });
    return () => { active = false; };
  }, []);
  const [book, setBook] = useState(null);
  const [view, setView] = useState('orders');
  const [filter, setFilter] = useState('all');
  const [selected, setSelected] = useState(null); // an order, or an event of a session

  // Reading a large log takes a moment, so the page first shows that it is busy.
  useEffect(() => {
    if (!log) return undefined;
    const timer = setTimeout(() => setBook(readLog(log.text)), 30);
    return () => clearTimeout(timer);
  }, [log]);

  const load = (text, name) => {
    setBook(null);
    setSelected(null);
    setFilter('all');
    setLog({ text, name });
  };
  const show = (nextView, nextFilter = 'all') => {
    setView(nextView);
    setFilter(nextFilter);
    setSelected(null);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([ordersCsv(book.orders)], { type: 'text/csv' }));
    Object.assign(document.createElement('a'), { href: url, download: 'orders.csv' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const problems = book ? book.orders.filter((o) => o.issues.length).length : 0;
  const missing = book ? book.sessions.reduce((n, s) => n + s.missing, 0) : 0;
  const faults = book ? book.sessions.reduce((n, s) => n + s.problems, 0) : 0;

  return (
    <Workspace
      id="orders"
      icon={ClipboardList}
      title="Orders and Sessions"
      description="See where every order ended up, and what went wrong on the connection."
      actions={log && <>
        <Tabs label="View" options={VIEWS} value={view} onChange={(v) => show(v)} />
        <button type="button" title="Export the orders as CSV" disabled={!book?.orders.length} onClick={download} className="fx-btn-primary"><Download className="h-4 w-4" /> Export</button>
        <button type="button" title="Reset" onClick={() => { setLog(null); setBook(null); setSelected(null); }} className="fx-btn-secondary"><RotateCcw className="h-4 w-4" /> Reset</button>
      </>}
      left={<LogSource log={log} busy={Boolean(log && !book)} detail={book ? `${plural(book.total, 'message')}${book.copies ? `, ${count(book.copies)} logged twice` : ''}` : ''} onLoad={load} sample={SAMPLE} action="Read log" placeholder="Paste a FIX log, one message per line…" />}
      right={selected && (view === 'orders' ? <OrderDetails key={selected.key} order={selected} /> : <><section aria-label="Event"><p className={`break-words text-sm font-medium ${TONE[selected.severity]}`}>{selected.text}</p></section><MessageDetails text={toWire(selected.message)} delimiter={'\x01'} /></>)}
      rightTitle={view === 'orders' ? 'Order' : 'Event'}
      onCloseRight={() => setSelected(null)}
    >
      {!log && <EmptyState icon={ClipboardList} title="Load a log to see its orders" onExample={() => load(SAMPLE, 'Sample log')}>You get each order with its fills, average price and last status, the ones nobody answered, and every gap, resend and silent period on the connection.</EmptyState>}
      {log && !book && <EmptyState busy title="Reading orders…" />}
      {book && book.total === 0 && <EmptyState icon={ClipboardList} title="No FIX messages in this log">Load a log with one FIX message per line.</EmptyState>}
      {book && book.total > 0 && <>
        <Stats items={[
          { label: 'Orders', value: count(book.orders.length), onClick: () => show('orders'), active: view === 'orders' && filter === 'all' },
          { label: 'Orders with problems', value: count(problems), tone: problems ? 'bad' : undefined, onClick: () => show('orders', 'problems'), active: view === 'orders' && filter === 'problems' },
          { label: 'Missing messages', value: count(missing), tone: missing ? 'bad' : undefined, onClick: () => show('sessions'), title: 'Show the sessions' },
          { label: 'Session events to check', value: count(faults), onClick: () => show('sessions'), active: view === 'sessions' },
        ]} />
        {view === 'orders' ? (book.orders.length ? <Orders orders={book.orders} filter={filter} onFilter={(f) => { setFilter(f); setSelected(null); }} selected={selected} onSelect={setSelected} /> : <EmptyState icon={ClipboardList} title="No orders in this log">It has no orders or execution reports. The Sessions view shows the rest.</EmptyState>)
          : book.sessions.map((s) => <Session key={s.key} session={s} selected={selected} onSelect={setSelected} />)}
      </>}
    </Workspace>
  );
}
