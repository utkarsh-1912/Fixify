'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Link2, Maximize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { getValueMeaning } from '@/lib/fixParser';
import { forOrderId, hasLinks, idSummary, linkedMessages, mergeCopies } from '@/lib/orderFlow';

const count = (n) => n.toLocaleString('en-US');
const tag = (m, t) => m.validation?.tags?.[t];
const senderOf = (m) => tag(m, '49') || 'Client';
const targetOf = (m) => tag(m, '56') || 'Server';
const typeName = (m) => m.validation?.msgTypeName || 'Message';
const clock = (m) => (Number.isNaN(m.timestampObj.getTime()) ? '' : m.timestampObj.toISOString().slice(11, 23));
const letter = (i) => String.fromCharCode(65 + (i % 26));
const isCurrent = (m, selected) => m.ids.includes(selected.id);
const SIZES = [5, 10, 20, 50, 100];
const ALL = 0;

/** The linked messages of the selected line, and the filters shared by the timeline and the sequence view. */
export function useOrderFlow(files, selected) {
  const [file, setFile] = useState('');
  const [orderId, setOrderId] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const linked = useMemo(() => (selected && hasLinks(selected) ? linkedMessages(files, selected) : []), [files, selected]);
  const fileNames = useMemo(() => files.map((f) => f.name).filter((name) => linked.some((m) => m.files[0] === name)), [files, linked]);
  const chosenFile = fileNames.includes(file) ? file : '';
  const inFiles = useMemo(() => mergeCopies(chosenFile ? linked.filter((m) => m.files[0] === chosenFile) : linked), [linked, chosenFile]);
  const ids = useMemo(() => idSummary(inFiles), [inFiles]);
  const chosenOrder = ids.orderIds.includes(orderId) ? orderId : '';
  const messages = useMemo(() => (chosenOrder ? forOrderId(inFiles, chosenOrder) : inFiles), [inFiles, chosenOrder]);

  const size = pageSize === ALL ? Math.max(1, messages.length) : pageSize;
  const pages = Math.max(1, Math.ceil(messages.length / size));
  const current = Math.min(page, pages);
  const start = (current - 1) * size;
  return {
    all: useMemo(() => mergeCopies(linked), [linked]), // without the filters, for the chain of IDs
    ids, messages, fileNames, start, pages, pageSize,
    page: current,
    shown: messages.slice(start, start + size),
    file: chosenFile,
    orderId: chosenOrder,
    fileMark: (m) => m.files.map((name) => letter(fileNames.indexOf(name))).join('+'),
    setPage,
    setPageSize: (n) => { setPageSize(n); setPage(1); },
    setFile: (v) => { setFile(v); setPage(1); },
    setOrderId: (v) => { setOrderId(v); setPage(1); },
    reset: () => { setOrderId(''); setPage(1); },
  };
}

function Id({ label, values }) {
  const [open, setOpen] = useState(false);
  const more = values.length - 1;
  return (
    <div className="min-w-0">
      <dt className="text-xs text-[var(--text-muted)]">{label}</dt>
      <dd className="font-mono text-xs font-semibold">
        <span className="flex items-baseline gap-1.5">
          <span className={open ? 'break-all' : 'truncate'} title={values[0]}>{values[0]}</span>
          {more > 0 && <button type="button" aria-expanded={open} title={open ? 'Show only the first' : values.slice(1, 31).join('\n')} onClick={() => setOpen(!open)} className="shrink-0 cursor-pointer rounded-md bg-[var(--shade-5)] px-1.5 font-sans font-medium text-[var(--text-muted)] hover:text-[var(--foreground)]">{open ? 'Less' : `+${more} more`}</button>}
        </span>
        {open && <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto">{values.slice(1).map((v) => <li key={v} className="break-all">{v}</li>)}</ul>}
      </dd>
    </div>
  );
}

/** What is shown, and the switches for it. Lays out in a narrow pane as well as in a wide pop-up. */
function FlowHeader({ flow, onChain, marks = false, children }) {
  const { ids, messages, fileNames } = flow;
  const from = messages[0] && senderOf(messages[0]);
  const parties = new Set(messages.flatMap((m) => [senderOf(m), targetOf(m)])).size;
  const sent = messages.filter((m) => senderOf(m) === from).length;
  return (
    <div className="space-y-2">
      <div className="flex items-start justify-between gap-2">
        <dl className="grid min-w-0 flex-1 grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-x-3 gap-y-1.5">
          {ids.clOrdIds.length > 0 && <Id label="Client order (11)" values={ids.clOrdIds} />}
          {ids.orderIds.length === 1 && <Id label="Broker order (37)" values={ids.orderIds} />}
          {ids.allocIds.length > 0 && <Id label="Allocation (70)" values={ids.allocIds} />}
          {ids.ioiIds.length > 0 && <Id label="Indication (23)" values={ids.ioiIds} />}
        </dl>
        <div className="flex shrink-0 gap-1">
          <button type="button" onClick={onChain} className="fx-icon-btn" title="Show how the IDs changed" aria-label="Show how the IDs changed"><Link2 aria-hidden="true" /></button>
          {children}
        </div>
      </div>
      {(fileNames.length > 1 || ids.orderIds.length > 1) && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-2">
          {fileNames.length > 1 && (
            <select aria-label="Files" value={flow.file} onChange={(e) => flow.setFile(e.target.value)} className="fx-input w-full">
              <option value="">All files merged</option>
              {fileNames.map((name, i) => <option key={name} value={name}>{marks ? `${letter(i)}: ${name}` : name}</option>)}
            </select>
          )}
          {ids.orderIds.length > 1 && (
            <select aria-label="Broker order" value={flow.orderId} onChange={(e) => flow.setOrderId(e.target.value)} className="fx-input w-full">
              <option value="">All {ids.orderIds.length} broker orders</option>
              {ids.orderIds.map((id) => <option key={id} value={id}>{id}</option>)}
            </select>
          )}
        </div>
      )}
      <p className="text-xs text-[var(--text-muted)]">
        {count(messages.length)} {messages.length === 1 ? 'message' : 'messages'}: {count(sent)} from {from}, {count(messages.length - sent)} from others, {parties} {parties === 1 ? 'party' : 'parties'}
      </p>
      {marks && fileNames.length > 1 && !flow.file && (
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--text-muted)]">
          {fileNames.map((name, i) => <span key={name} className="flex min-w-0 items-center gap-1"><b className="fx-file-mark">{letter(i)}</b><span className="truncate" title={name}>{name}</span></span>)}
        </p>
      )}
    </div>
  );
}

function FlowPager({ flow }) {
  if (flow.messages.length <= SIZES[0]) return null;
  return (
    <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
      <select aria-label="Messages per page" value={flow.pageSize} onChange={(e) => flow.setPageSize(Number(e.target.value))} className="fx-input">
        {SIZES.map((n) => <option key={n} value={n}>{n} per page</option>)}
        <option value={ALL}>All {count(flow.messages.length)}</option>
      </select>
      <div className="flex items-center gap-1 whitespace-nowrap tabular-nums">
        <button type="button" disabled={flow.page === 1} onClick={() => flow.setPage(1)} className="fx-icon-btn" title="First page" aria-label="First page"><ChevronsLeft aria-hidden="true" /></button>
        <button type="button" disabled={flow.page === 1} onClick={() => flow.setPage(flow.page - 1)} className="fx-icon-btn" title="Previous page" aria-label="Previous page"><ChevronLeft aria-hidden="true" /></button>
        {flow.page} / {count(flow.pages)}
        <button type="button" disabled={flow.page === flow.pages} onClick={() => flow.setPage(flow.page + 1)} className="fx-icon-btn" title="Next page" aria-label="Next page"><ChevronRight aria-hidden="true" /></button>
        <button type="button" disabled={flow.page === flow.pages} onClick={() => flow.setPage(flow.pages)} className="fx-icon-btn" title="Last page" aria-label="Last page"><ChevronsRight aria-hidden="true" /></button>
      </div>
    </div>
  );
}

const None = () => <p className="py-6 text-center text-xs text-[var(--text-muted)]">This message has no order, allocation or indication ID to follow.</p>;

/** What the message says about the order, in the words of the FIX dictionary. */
function outcomeOf(m) {
  const [status, exec] = [tag(m, '39'), tag(m, '150')];
  const modern = !/^FIX\.4\.[0-3]/.test(tag(m, '8') || 'FIX.4.4');
  let code = null;
  if (modern && exec !== undefined && exec !== 'F') code = ['150', exec];
  else if (status !== undefined) code = ['39', status];
  else if (exec !== undefined) code = ['150', exec];
  else if (m.msgType === '6' && tag(m, '28') !== undefined) code = ['28', tag(m, '28')];
  else if (['J', 'P', 'AK'].includes(m.msgType) && (tag(m, '87') ?? tag(m, '71')) !== undefined) code = tag(m, '87') !== undefined ? ['87', tag(m, '87')] : ['71', tag(m, '71')];
  return code && getValueMeaning(...code);
}
const toneOf = (outcome) => {
  if (/reject|cancel|expire|done for day/i.test(outcome || '')) return 'text-bad';
  if (/partial/i.test(outcome || '')) return 'text-[var(--shade-2)]';
  if (/fill|trade/i.test(outcome || '')) return 'text-ok';
  return /new/i.test(outcome || '') ? 'text-[var(--primary)]' : 'text-[var(--text-muted)]';
};
/** Everything a message reports about its state, for the sequence view. */
const statesOf = (m) => [['Exec', '150'], ['Status', '39'], ['Type', '28'], ['Allocation', '87']]
  .map(([label, t]) => [label, tag(m, t) && getValueMeaning(t, tag(m, t)), tag(m, t)])
  .filter(([, meaning, value]) => meaning && meaning !== value)
  .map(([label, meaning]) => `${label}: ${meaning}`);
const idOf = (m) => (tag(m, '70') ? `Allocation ${tag(m, '70')}` : tag(m, '23') ? `Indication ${tag(m, '23')}` : m.clOrdID ? `Order ${m.clOrdID}` : tag(m, '37') ? `Broker order ${tag(m, '37')}` : '');
const gapBefore = (messages, i) => (i > 0 ? `+${count(messages[i].timestampObj.getTime() - messages[i - 1].timestampObj.getTime())} ms` : '');

export function OrderTimeline({ flow, selected, onSelect, onChain }) {
  if (!flow.messages.length) return <None />;
  const manyFiles = flow.fileNames.length > 1;
  return (
    <div className="space-y-3">
      <FlowHeader flow={flow} onChain={onChain} marks />
      <FlowPager flow={flow} />
      <ol className="ml-1.5 space-y-1.5 border-l border-[var(--border)] pl-3.5">
        {flow.shown.map((m, i) => {
          const at = flow.start + i;
          const current = isCurrent(m, selected);
          const outcome = outcomeOf(m);
          const details = [tag(m, '55'), tag(m, '38'), tag(m, '44') && `at ${tag(m, '44')}`].filter(Boolean).join(' ');
          return (
            <li key={m.id} className="relative">
              <span aria-hidden="true" className={`absolute -left-[1.125rem] top-3 h-2 w-2 rounded-full ${current ? 'bg-[var(--primary)]' : 'bg-[var(--text-faint)]'}`} />
              <button type="button" aria-current={current || undefined} onClick={() => onSelect(m)} className={`block w-full cursor-pointer space-y-0.5 rounded-lg border px-2.5 py-2 text-left text-xs ${current ? 'border-[var(--primary-border)] bg-[var(--primary-faint)]' : 'border-[var(--border)] hover:bg-[var(--card-hover)]'}`}>
                <span className="flex items-baseline justify-between gap-2">
                  <b className="min-w-0 truncate">{typeName(m)} <span className="font-normal text-[var(--text-muted)]">{m.msgType}</span></b>
                  {outcome && <span className={`shrink-0 font-medium ${toneOf(outcome)}`}>{outcome}</span>}
                </span>
                {idOf(m) && <span className="block truncate font-mono text-[var(--text-muted)]" title={idOf(m)}>{idOf(m)}</span>}
                {details && <span className="block text-[var(--text-muted)]">{details}</span>}
                {tag(m, '58') && <span className="block break-words">{tag(m, '58')}</span>}
                <span className="flex flex-wrap items-center gap-x-2 font-mono text-[var(--text-muted)]">
                  {manyFiles && <b className="fx-file-mark" title={m.files.join(' and ')}>{flow.fileMark(m)}</b>}
                  <span>{clock(m)}</span><span>#{m.validation?.msgSeqNum || '?'}</span><span className="ml-auto">{gapBefore(flow.messages, at)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <FlowPager flow={flow} />
    </div>
  );
}

const ROW = 46;
const HEAD = 40;
const cut = (text, width) => {
  const max = Math.max(4, Math.floor(width / 6.4));
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

/** The messages as arrows between the parties. `onExpand` offers the full-size view; without it this is that view. */
export function SequenceFlow({ flow, selected, onSelect, onChain, onExpand }) {
  const box = useRef(null);
  const [room, setRoom] = useState(340);
  const [zoom, setZoom] = useState(1);
  const some = flow.messages.length > 0;
  useEffect(() => {
    if (!box.current) return undefined;
    const watch = new ResizeObserver(([e]) => setRoom(Math.floor(e.contentRect.width)));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, [some]);
  if (!some) return <None />;

  // Only the parties of the messages on this page, so a busy log does not squeeze the ones that matter.
  const parties = [...new Set([...flow.shown.slice(0, 1), ...flow.shown].flatMap((m) => [senderOf(m), targetOf(m)]))];
  const lane = Math.max(150, room / parties.length) * zoom;
  const width = lane * parties.length;
  const x = (party) => lane * (parties.indexOf(party) + 0.5);
  const height = flow.shown.length * ROW + 12;

  return (
    <div className="space-y-3">
      <FlowHeader flow={flow} onChain={onChain}>
        <button type="button" onClick={() => setZoom((z) => Math.max(0.4, z - 0.2))} disabled={zoom <= 0.4} className="fx-icon-btn" title="Zoom out" aria-label="Zoom out"><ZoomOut aria-hidden="true" /></button>
        <button type="button" onClick={() => setZoom((z) => Math.min(2.4, z + 0.2))} disabled={zoom >= 2.4} className="fx-icon-btn" title="Zoom in" aria-label="Zoom in"><ZoomIn aria-hidden="true" /></button>
        {zoom !== 1 && <button type="button" onClick={() => setZoom(1)} className="fx-icon-btn w-auto px-1.5 text-xs tabular-nums" title="Reset zoom" aria-label="Reset zoom">{Math.round(zoom * 100)}% <RotateCcw className="ml-1 h-3 w-3" aria-hidden="true" /></button>}
        {onExpand && <button type="button" onClick={onExpand} className="fx-icon-btn" title="Expand" aria-label="Expand sequence flow"><Maximize2 aria-hidden="true" /></button>}
      </FlowHeader>
      <FlowPager flow={flow} />
      <div ref={box} className={`fx-custom-scroll overflow-auto rounded-lg border border-[var(--border)] ${onExpand ? 'max-h-[60vh]' : 'max-h-[62vh]'}`}>
        <div style={{ width }}>
          <div className="sticky top-0 z-10 flex border-b border-[var(--border)] bg-[var(--card)]" style={{ height: HEAD }}>
            {parties.map((party) => <div key={party} className="flex items-center justify-center px-1.5" style={{ width: lane }}><span className="truncate rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-0.5 font-mono text-xs font-semibold" title={party}>{party}</span></div>)}
          </div>
          <svg width={width} height={height} role="group" aria-label="Sequence of messages" className="block font-mono text-[11px]">
            {parties.map((party) => <line key={party} x1={x(party)} x2={x(party)} y1={0} y2={height} stroke="var(--border)" strokeDasharray="4 4" />)}
            {flow.shown.map((m, i) => {
              const [from, to] = [x(senderOf(m)), x(targetOf(m))];
              const y = i * ROW + 28;
              const current = isCurrent(m, selected);
              const outcome = outcomeOf(m);
              const bad = m.msgType === '3' || m.msgType === '9' || toneOf(outcome) === 'text-bad';
              const line = current ? 'var(--primary)' : bad ? 'var(--bad)' : 'var(--text-muted)';
              const dir = Math.sign(to - from);
              const [mid, span] = dir ? [(from + to) / 2, Math.abs(to - from)] : [from, lane];
              const note = [`#${m.validation?.msgSeqNum || '?'}`, ...statesOf(m), gapBefore(flow.messages, flow.start + i)].filter(Boolean).join(' · ');
              const pick = () => onSelect(m);
              return (
                <g key={m.id} role="button" tabIndex={0} aria-label={`${typeName(m)} from ${senderOf(m)} to ${targetOf(m)}, ${note}`} onClick={pick} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }} className="group cursor-pointer outline-none">
                  <title>{`${typeName(m)}\n${note}\n${clock(m)}\n${m.files.join(' and ')}`}</title>
                  <rect x={0} y={y - 21} width={width} height={ROW} fill="var(--primary-faint)" className={current ? '' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100'} />
                  {dir !== 0 && <>
                    <line x1={from} x2={to - dir * 5} y1={y} y2={y} stroke={line} strokeWidth={current ? 2 : 1.25} strokeDasharray={bad ? '4 3' : undefined} />
                    <polygon points={`${to - dir * 7},${y - 4} ${to},${y} ${to - dir * 7},${y + 4}`} fill={line} />
                  </>}
                  <circle cx={from} cy={y} r={3} fill={line} />
                  <text x={mid} y={y - 7} textAnchor="middle" fontWeight="600" fill={current ? 'var(--primary)' : 'var(--foreground)'}>{cut(`${typeName(m)} (${m.msgType})`, span)}</text>
                  <text x={mid} y={y + 14} textAnchor="middle" fill={bad ? 'var(--bad)' : 'var(--text-muted)'}>{cut(note, span)}</text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
}
