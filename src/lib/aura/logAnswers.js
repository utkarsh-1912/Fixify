import { FIX_VALUES } from '@/lib/fixTags';
import { getTagValue } from '@/lib/fixParser';
import { CODE_ADVICE } from './topics';
import { readQuestion } from './words';

/**
 * Answers about the log that is loaded in FIXify. It runs in the browser, so the log is never sent anywhere.
 * Returns { answer, related } or null when the question is not about the log.
 */

const ABOUT_LOG = /\b(my|this|the|our|loaded|current|active)\s+(\w+\s+)?(log|logs|file|capture)\b|\bin (the )?logs?\b/i;
const ORDER_ID = /\border(?:\s+id)?\s+["'#]?([\w.:-]*\d[\w.:-]*)/i;
const code = (t) => `\`${t}\``;
const count = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const typeName = (t) => FIX_VALUES[35][t] ?? 'Unknown type';
const RELATED = ['Summarize my log', 'Any rejects in my log?', 'Any sequence gaps in my log?'];

function* messagesOf(log) {
  let line = 0;
  for (const text of log.split('\n')) {
    line++;
    const at = text.search(/8=FIXT?\.\d/);
    if (at !== -1) yield { line, text: text.slice(at) };
  }
}
const time = (m) => (getTagValue(m.text, '52') || '').replace(/^\d{8}-/, '');

function rejects(log) {
  const found = [];
  let total = 0;
  for (const m of messagesOf(log)) {
    const type = getTagValue(m.text, '35');
    let reason = null;
    if (type === '8' && getTagValue(m.text, '39') === '8') reason = ['103', 'Order'];
    else if (type === '9') reason = ['102', 'Cancel or change'];
    else if (type === '3') reason = ['373', 'Message'];
    else if (type === 'j') reason = ['380', 'Business message'];
    if (!reason) continue;
    total++;
    const value = getTagValue(m.text, reason[0]) || '';
    const key = `${reason[0]}=${value}`;
    const same = found.find((f) => f.key === key);
    if (same) same.lines.push(m.line);
    else found.push({ key, what: reason[1], label: FIX_VALUES[reason[0]]?.[value] ?? (value ? 'not a standard code' : 'no reason code'), text: getTagValue(m.text, '58') || '', lines: [m.line], hasCode: Boolean(value) });
  }
  if (!total) return { answer: 'There are no rejects in the loaded log: no rejected orders (`39=8`), cancel rejects (`35=9`), session rejects (`35=3`) or business rejects (`35=j`).', related: RELATED };
  found.sort((a, b) => b.lines.length - a.lines.length);
  const lines = found.slice(0, 8).map((f) => `- **${f.what} rejected, ${f.lines.length}×**${f.hasCode ? ` ${code(f.key)}` : ''} ${f.label}.${f.text ? ` "${f.text.slice(0, 120)}".` : ''} ${f.lines.length === 1 ? 'Line' : 'Lines'} ${f.lines.slice(0, 5).join(', ')}${f.lines.length > 5 ? ' and more' : ''}.${CODE_ADVICE[f.key] ? ` ${CODE_ADVICE[f.key]}` : ''}`);
  return { answer: `The loaded log has **${count(total, 'reject')}**:\n\n${lines.join('\n')}`, related: RELATED };
}

function gaps(log) {
  const next = new Map();
  const found = [];
  let total = 0;
  for (const m of messagesOf(log)) {
    const seq = Number(getTagValue(m.text, '34'));
    if (!seq || getTagValue(m.text, '43') === 'Y') continue;
    const route = `${getTagValue(m.text, '49') || '?'} → ${getTagValue(m.text, '56') || '?'}`;
    const expected = next.get(route);
    const reset = getTagValue(m.text, '141') === 'Y' || (getTagValue(m.text, '35') === 'A' && seq === 1);
    if (expected && !reset && seq > expected) { total++; if (found.length < 8) found.push(`- **${route}**: ${seq - expected === 1 ? `${expected} is missing` : `${expected} to ${seq - 1} are missing`}, before line ${m.line}.`); }
    if (expected && !reset && seq < expected) { total++; if (found.length < 8) found.push(`- **${route}**: went back from ${expected - 1} to ${seq} at line ${m.line}.`); }
    // A Sequence Reset says which number comes next.
    const newSeq = getTagValue(m.text, '35') === '4' ? Number(getTagValue(m.text, '36')) : 0;
    next.set(route, newSeq || seq + 1);
  }
  if (!next.size) return null;
  if (!total) return { answer: `No gaps. The sequence numbers run without a break in ${count(next.size, 'direction')}: ${[...next.keys()].slice(0, 4).join(', ')}.`, related: RELATED };
  return { answer: `I found **${count(total, 'break')}** in the sequence numbers:\n\n${found.join('\n')}${total > found.length ? `\n- and ${total - found.length} more` : ''}\n\nA log that was filtered or cut also shows gaps like this.`, related: ['How do I replay missed messages?', ...RELATED.slice(0, 2)] };
}

function summary(log) {
  const types = new Map();
  const routes = new Map();
  const orders = new Set();
  let total = 0, first = '', last = '';
  for (const m of messagesOf(log)) {
    total++;
    const type = getTagValue(m.text, '35') || '?';
    types.set(type, (types.get(type) ?? 0) + 1);
    const route = `${getTagValue(m.text, '49') || '?'} → ${getTagValue(m.text, '56') || '?'}`;
    routes.set(route, (routes.get(route) ?? 0) + 1);
    if (type === 'D') orders.add(getTagValue(m.text, '11'));
    const t = getTagValue(m.text, '52') || '';
    if (t && (!first || t < first)) first = t;
    if (t > last) last = t;
  }
  if (!total) return { answer: 'The loaded log has no FIX messages in it.', related: [] };
  const top = [...types].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t, n]) => `- ${typeName(t)} (${code(`35=${t}`)}): ${n.toLocaleString('en-US')}`);
  return {
    answer: `The loaded log has **${count(total, 'message')}**${orders.size ? ` and **${count(orders.size, 'new order')}**` : ''}${first ? `, from ${first} to ${last} UTC` : ''}.\n\n${top.join('\n')}\n\nBetween: ${[...routes].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([r, n]) => `${r} (${n.toLocaleString('en-US')})`).join(', ')}.`,
    related: RELATED.slice(1),
  };
}

function orderStory(log, id) {
  const ids = new Set([id]);
  const steps = [];
  for (const m of messagesOf(log)) {
    const own = ['11', '37', '41'].map((t) => getTagValue(m.text, t)).filter((v) => v && v !== 'NONE');
    if (!own.some((v) => ids.has(v))) continue;
    own.forEach((v) => ids.add(v));
    const type = getTagValue(m.text, '35');
    const status = FIX_VALUES[39][getTagValue(m.text, '39')];
    const qty = getTagValue(m.text, '32');
    const text = getTagValue(m.text, '58');
    steps.push(`- ${time(m) || `line ${m.line}`} **${typeName(type)}**${status && type !== 'D' ? `: ${status}` : ''}${Number(qty) > 0 ? `, ${qty} at ${getTagValue(m.text, '31')}` : ''}${text ? `, "${text.slice(0, 80)}"` : ''}`);
  }
  if (!steps.length) return null;
  const shown = steps.length > 14 ? [...steps.slice(0, 9), `- … ${steps.length - 13} more …`, ...steps.slice(-4)] : steps;
  return { answer: `Order **${id}** has ${count(steps.length, 'message')} in the loaded log:\n\n${shown.join('\n')}`, related: ['Any rejects in my log?', 'ExecType vs OrdStatus'] };
}

export const mayBeAboutLog = (question) => ABOUT_LOG.test(question) || ORDER_ID.test(question);

export function answerFromLog(question, log) {
  const id = question.match(ORDER_ID)?.[1];
  if (log && id) {
    const story = orderStory(log, id);
    if (story) return story;
  }
  if (!ABOUT_LOG.test(question)) return null;
  if (!log) return { answer: 'No log is loaded yet. Load one in **Logs Processor** and ask me again.', related: ['How do I cancel an order?', 'What does 103=3 mean?'] };
  const { stems } = readQuestion(question);
  if (stems.includes('reject') || stems.includes('error') || /wrong|problem|fail/i.test(question)) return rejects(log);
  if (stems.includes('gap') || stems.includes('sequence') || stems.includes('miss')) return gaps(log) ?? summary(log);
  return summary(log);
}
