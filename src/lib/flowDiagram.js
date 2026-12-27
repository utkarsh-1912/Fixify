import dagre from 'dagre';
import { validateFIXMessage } from './fixParser';
import { FIX_VALUES } from './fixTags';
import { parseFixTimestamp } from './fixWire';

/** Reading a FIX log as a conversation, and the editable chart next to it. Nothing here touches the page. */

export const MAX_MESSAGES = 20000;
export const MAX_BOXES = 2000;
const HEARTBEATS = new Set(['0', '1']);

/* ── Sequence ──────────────────────────────────────────────────────── */

const clean = (n) => (n && Number(n) ? String(Number(n)) : '');

function describe(type, t) {
  const side = FIX_VALUES[54]?.[t['54']] ?? '';
  const what = [side, clean(t['38']), t['55']].filter(Boolean).join(' ');
  const status = FIX_VALUES[39]?.[t['39']] ?? '';
  switch (type) {
    case 'D': case 'G': return `${what}${clean(t['44']) ? ` @ ${clean(t['44'])}` : ''}`;
    case 'F': return what || `Cancel ${t['41'] ?? ''}`.trim();
    case '8':
      if (t['39'] === '8') return `Rejected: ${t['58'] || FIX_VALUES[103]?.[t['103']] || 'no reason given'}`;
      return `${status}${clean(t['32']) ? `, ${clean(t['32'])} @ ${clean(t['31']) || '?'}` : ''}`;
    case '9': return t['58'] || FIX_VALUES[102]?.[t['102']] || '';
    case '3': return t['58'] || FIX_VALUES[373]?.[t['373']] || '';
    case 'j': return t['58'] || FIX_VALUES[380]?.[t['380']] || '';
    case 'A': return t['108'] ? `Heartbeat every ${t['108']} s` : '';
    case '2': return `From ${t['7'] ?? '?'} to ${!t['16'] || t['16'] === '0' ? 'now' : t['16']}`;
    case '4': return `Next is ${t['36'] ?? '?'}`;
    default: return t['55'] || t['58'] || '';
  }
}

/** { parties, messages, orders, total } The first MAX_MESSAGES messages of a log, in the order they appear. */
export function readSequence(text, max = MAX_MESSAGES) {
  const messages = [];
  const parties = new Map();
  const parent = new Map(); // which IDs belong to one order
  const root = (id) => { let r = id; while (parent.get(r) !== r) r = parent.get(r); while (parent.get(id) !== r) { const n = parent.get(id); parent.set(id, r); id = n; } return r; };
  let total = 0, lineNo = 0;

  for (const raw of (text || '').split(/\r?\n/)) {
    lineNo++;
    const at = raw.search(/8=FIXT?\.\d/);
    if (at === -1) continue;
    total++;
    if (messages.length >= max) continue;
    const line = raw.slice(at).trim();
    const parsed = validateFIXMessage(line, undefined, { light: true });
    if (!parsed) continue;
    const t = parsed.tags;
    const type = t['35'] || '?';
    const from = t['49'] || 'Unknown', to = t['56'] || 'Unknown';
    for (const p of [from, to]) parties.set(p, (parties.get(p) ?? 0) + 1);
    const ids = ['11', '41', '37'].map((tag) => t[tag]).filter((v) => v && v !== 'NONE' && v !== '0');
    ids.forEach((v) => { if (!parent.has(v)) parent.set(v, v); });
    ids.slice(1).forEach((v) => { const a = root(ids[0]), b = root(v); if (a !== b) parent.set(b, a); });
    messages.push({
      i: messages.length, line: lineNo, text: line, from, to, type,
      name: FIX_VALUES[35]?.[type] ?? `Type ${type}`,
      detail: describe(type, t),
      time: (t['52'] || '').replace(/^\d{8}-/, ''),
      ms: parseFixTimestamp(t['52']),
      seq: t['34'] || '',
      id: ids[0] ?? '',
      symbol: t['55'] || '',
      errors: parsed.errors ?? [],
      rejected: ['3', '9', 'j'].includes(type) || (type === '8' && t['39'] === '8'),
    });
  }

  const orders = new Map();
  for (const msg of messages) {
    msg.order = msg.id ? root(msg.id) : '';
    if (!msg.order) continue;
    const o = orders.get(msg.order) ?? { id: msg.order, name: msg.id, symbol: '', count: 0 };
    o.count++;
    o.symbol ||= msg.symbol;
    orders.set(msg.order, o);
  }
  return { parties: [...parties.keys()], messages, orders: [...orders.values()], total };
}

export function filterSequence(messages, { order = '', heartbeats = true, problems = false } = {}) {
  return messages.filter((m) => (!order || m.order === order) && (heartbeats || !HEARTBEATS.has(m.type)) && (!problems || m.rejected || m.errors.length > 0));
}

/** "+45 ms", "+15 s", "+2 min": the wait since the message before. Empty when unknown. */
export function gapText(before, now) {
  if (before == null || now == null || now < before) return '';
  const ms = now - before;
  if (ms < 1000) return `+${ms} ms`;
  if (ms < 60000) return `+${Number((ms / 1000).toFixed(1))} s`;
  if (ms < 3600000) return `+${Number((ms / 60000).toFixed(1))} min`;
  return `+${Number((ms / 3600000).toFixed(1))} h`;
}

const MERMAID = { '#': '#35;', ';': '#59;', '"': '#quot;', '<': '#lt;', '>': '#gt;' };
const mermaidText = (s) => String(s).replace(/[\r\n]+/g, ' ').replace(/[#;"<>]/g, (c) => MERMAID[c]);

export function sequenceToMermaid(messages) {
  const names = [...new Set(messages.flatMap((m) => [m.from, m.to]))];
  const key = (p) => `P${names.indexOf(p) + 1}`;
  return ['sequenceDiagram', ...names.map((n) => `  participant ${key(n)} as ${mermaidText(n)}`),
    ...messages.map((m) => `  ${key(m.from)}->>${key(m.to)}: ${mermaidText(`${m.name}${m.detail ? `, ${m.detail}` : ''}`)}`)].join('\n') + '\n';
}

/* ── Chart ─────────────────────────────────────────────────────────── */

export const SHAPES = ['start', 'process', 'decision', 'milestone', 'end'];
const SIZE = { decision: [128, 128], default: [190, 60] };
const sizeOf = (type) => SIZE[type] ?? SIZE.default;

/** Places every box from left to right ("LR") or from top to bottom ("TB"). */
export function layoutChart({ nodes, edges }, direction = 'LR') {
  const g = new dagre.graphlib.Graph().setGraph({ rankdir: direction, nodesep: 40, ranksep: direction === 'TB' ? 50 : 90 });
  g.setDefaultEdgeLabel(() => ({}));
  nodes.forEach((n) => { const [width, height] = sizeOf(n.type); g.setNode(n.id, { width, height }); });
  edges.forEach((e) => g.setEdge(e.source, e.target));
  dagre.layout(g);
  const [sourcePosition, targetPosition] = direction === 'TB' ? ['bottom', 'top'] : ['right', 'left'];
  return {
    nodes: nodes.map((n) => { const p = g.node(n.id); const [w, h] = sizeOf(n.type); return { ...n, sourcePosition, targetPosition, position: { x: p.x - w / 2, y: p.y - h / 2 } }; }),
    edges,
  };
}

export const chartDirection = ({ nodes }) => (nodes.some((n) => n.sourcePosition === 'bottom') ? 'TB' : 'LR');

export function sequenceToChart(messages) {
  const nodes = messages.map((m, i) => ({
    id: `m${i + 1}`,
    type: i === 0 ? 'start' : i === messages.length - 1 ? 'end' : 'process',
    position: { x: 0, y: 0 },
    data: { label: m.name, note: m.detail || `${m.from} to ${m.to}`, raw: m.text, problem: m.rejected || m.errors.length > 0 },
  }));
  const edges = messages.slice(1).map((m, i) => ({ id: `e${i + 1}`, source: `m${i + 1}`, target: `m${i + 2}`, label: gapText(messages[i].ms, m.ms) }));
  return layoutChart({ nodes, edges }, messages.length > 4 ? 'TB' : 'LR'); // a long row would be too small to read
}

/**
 * A chart from storage, a template or a file, in today's shape. Reads what older versions saved, where the message
 * was kept as a tag list. Returns null when it is not a chart; boxes and arrows that make no sense are left out.
 */
export function readChart(input) {
  if (!input || !Array.isArray(input.nodes) || !Array.isArray(input.edges)) return null;
  const text = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, max) : '');
  const ids = new Set();
  const nodes = [];
  for (const n of input.nodes.slice(0, MAX_BOXES)) {
    const id = text(n?.id, 100);
    if (!id || ids.has(id)) continue;
    ids.add(id);
    const meta = n.data?.meta ?? {};
    const raw = text(n.data?.raw, 20000) || (Array.isArray(meta.tagList) ? meta.tagList.map((f) => `${f?.tag}=${f?.val}|`).join('') : '');
    const node = {
      id,
      type: SHAPES.includes(n.type) ? n.type : 'process',
      position: { x: Number.isFinite(n.position?.x) ? n.position.x : 0, y: Number.isFinite(n.position?.y) ? n.position.y : 0 },
      data: { label: text(n.data?.label, 200) || 'Untitled' },
    };
    const note = text(n.data?.note, 300) || text(meta.clOrdID, 100);
    if (note) node.data.note = note;
    if (raw) node.data.raw = raw.slice(0, 20000);
    if (n.data?.problem || meta.errors?.length > 0) node.data.problem = true;
    if (n.sourcePosition === 'bottom') Object.assign(node, { sourcePosition: 'bottom', targetPosition: 'top' });
    nodes.push(node);
  }
  const used = new Set();
  const edges = [];
  for (const e of input.edges.slice(0, MAX_BOXES * 4)) {
    if (!ids.has(String(e?.source)) || !ids.has(String(e?.target))) continue;
    let id = text(e.id, 250) || `${e.source}-${e.target}`;
    while (used.has(id)) id += '_';
    used.add(id);
    edges.push({ id, source: String(e.source), target: String(e.target), label: text(e.label, 200), ...(e.sourceHandle === 'side' ? { sourceHandle: 'side' } : {}) });
  }
  return { nodes, edges };
}

export function chartToMermaid({ nodes, edges }) {
  const key = new Map(nodes.map((n, i) => [n.id, `n${i + 1}`]));
  const shape = { start: ['(["', '"])'], end: ['(["', '"])'], decision: ['{"', '"}'], milestone: ['[["', '"]]'], process: ['["', '"]'] };
  const lines = nodes.map((n) => `  ${key.get(n.id)}${shape[n.type][0]}${mermaidText(n.data.label)}${shape[n.type][1]}`);
  const arrows = edges.map((e) => `  ${key.get(e.source)} -->${e.label ? `|"${mermaidText(e.label)}"|` : ''} ${key.get(e.target)}`);
  return [`flowchart ${chartDirection({ nodes })}`, ...lines, ...arrows].join('\n') + '\n';
}

/** The order in which playback visits the boxes: along the arrows, starting from boxes nothing points to. */
export function chartSteps({ nodes, edges }) {
  const waiting = new Map(nodes.map((n) => [n.id, 0]));
  edges.forEach((e) => waiting.set(e.target, waiting.get(e.target) + 1));
  const next = new Map(nodes.map((n) => [n.id, []]));
  edges.forEach((e) => next.get(e.source).push(e.target));
  const queue = nodes.filter((n) => !waiting.get(n.id)).map((n) => n.id);
  const seen = new Set(queue);
  for (let i = 0; i < queue.length; i++) {
    for (const id of next.get(queue[i])) {
      waiting.set(id, waiting.get(id) - 1);
      if (waiting.get(id) <= 0 && !seen.has(id)) { seen.add(id); queue.push(id); }
    }
  }
  return [...queue, ...nodes.map((n) => n.id).filter((id) => !seen.has(id))];
}

/* ── Undo ──────────────────────────────────────────────────────────── */

const KEEP = 50;
export const newHistory = (present) => ({ past: [], present, future: [] });

/** set: change without a step (moving, selecting). commit: a change that can be undone. mark: remember now, before a drag. */
export function historyReducer(h, action) {
  const step = () => [...h.past, h.present].slice(-KEEP);
  const apply = (change) => (typeof change === 'function' ? change(h.present) : change);
  switch (action.type) {
    case 'set': return { ...h, present: apply(action.change) };
    case 'mark': return { past: step(), present: h.present, future: [] };
    case 'commit': return { past: step(), present: apply(action.change), future: [] };
    case 'undo': return h.past.length ? { past: h.past.slice(0, -1), present: h.past.at(-1), future: [h.present, ...h.future] } : h;
    case 'redo': return h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) } : h;
    default: return h;
  }
}
