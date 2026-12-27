// Checks a log against a counterparty's certification tests: was each scenario sent, and did the expected answer come back?

import { messageName, parseFixFile } from './fixFileDiff';
import { validateFIXMessage } from './fixParser';
import { buildFixMessage, fixTimestamp } from './fixWire';
import { buildOrders, buildSessions, cell, plain, sentAt, withoutCopies } from './sessionBook';

/**
 * The usual tests. `send` and `expect` are rules such as "35=D 40=1,2"; "or" separates alternatives and * means any value.
 * strict: true when any other answer is a failure, 'answered' when only silence is. Otherwise the test counts as not seen yet.
 * on: whether the test is required until the user says otherwise.
 */
export const TESTS = [
  { id: 'logon', group: 'Session', label: 'Logon is accepted', send: '35=A', expect: '35=A', strict: true, on: true },
  { id: 'heartbeat', group: 'Session', label: 'Heartbeats are sent', send: '35=0', on: true },
  { id: 'test-request', group: 'Session', label: 'Test request is answered with its ID', send: '35=1', expect: '35=0', strict: true, on: true },
  { id: 'resend', group: 'Session', label: 'Resend request is answered', send: '35=2', expect: '35=4 or 43=Y', strict: true, on: true },
  { id: 'logout', group: 'Session', label: 'Logout is confirmed', send: '35=5', expect: '35=5', strict: true, on: true },
  { id: 'accepted', group: 'Orders', label: 'New order is accepted', send: '35=D', expect: '35=8 39=0', strict: true, on: true },
  { id: 'part-fill', group: 'Orders', label: 'Order is partly filled', send: '35=D', expect: '35=8 39=1', on: true },
  { id: 'fill', group: 'Orders', label: 'Order is filled', send: '35=D', expect: '35=8 39=2', on: true },
  { id: 'rejected', group: 'Orders', label: 'Order is rejected', send: '35=D', expect: '35=8 39=8', on: true },
  { id: 'cancelled', group: 'Cancel and replace', label: 'Cancel is accepted', send: '35=F', expect: '35=8 39=4 or 35=8 150=4', strict: 'answered', on: true },
  { id: 'cancel-refused', group: 'Cancel and replace', label: 'Cancel is refused', send: '35=F', expect: '35=9', strict: 'answered', on: true },
  { id: 'replaced', group: 'Cancel and replace', label: 'Replace is accepted', send: '35=G', expect: '35=8 150=5 or 35=8 39=5', strict: 'answered', on: true },
  { id: 'replace-refused', group: 'Cancel and replace', label: 'Replace is refused', send: '35=G', expect: '35=9', strict: 'answered', on: false },
  { id: 'market', group: 'Order types', label: 'Market order', send: '35=D 40=1', expect: '35=8 39=0,1,2', strict: true, on: true },
  { id: 'limit', group: 'Order types', label: 'Limit order', send: '35=D 40=2', expect: '35=8 39=0,1,2', strict: true, on: true },
  { id: 'stop', group: 'Order types', label: 'Stop order', send: '35=D 40=3', expect: '35=8 39=0,1,2', strict: true, on: false },
  { id: 'stop-limit', group: 'Order types', label: 'Stop limit order', send: '35=D 40=4', expect: '35=8 39=0,1,2', strict: true, on: false },
  { id: 'ioc', group: 'Order types', label: 'Immediate or cancel', send: '35=D 59=3', expect: '35=8 39=1,2,4,C', strict: true, on: false },
  { id: 'fok', group: 'Order types', label: 'Fill or kill', send: '35=D 59=4', expect: '35=8 39=2,4,C', strict: true, on: false },
  { id: 'sell', group: 'Order types', label: 'Sell order', send: '35=D 54=2', expect: '35=8 39=0,1,2', strict: true, on: true },
  { id: 'short-sell', group: 'Order types', label: 'Short sell order', send: '35=D 54=5', expect: '35=8 39=0,1,2', strict: true, on: false },
  { id: 'wire', group: 'Message quality', label: 'Every length and checksum is correct', check: 'wire', on: true },
  { id: 'gaps', group: 'Message quality', label: 'Missing messages were sent again', check: 'gaps', on: true },
  { id: 'rejects', group: 'Message quality', label: 'No message was rejected as invalid', check: 'rejects', on: true },
];

export const OWN_GROUP = 'Your own tests';
export const EMPTY_PLAN = { name: '', required: {}, custom: [] };
const MAX_CUSTOM = 100;
const MAX_TEXT = 200;
const WINDOW = 2000; // how far on an answer without any ID to match is looked for

/** "35=D 40=1,2 or 35=G" as [[[tag, values], …], …]. Throws a message people can act on. */
export function parseRule(text) {
  const parts = String(text ?? '').trim().split(/\s+or\s+/i);
  return parts.map((part) => {
    const conditions = part.split(/[\s|]+/).filter(Boolean).map((token) => {
      const m = /^(\d{1,5})=(.+)$/.exec(token);
      if (!m) throw new Error(token ? `"${token}" is not a tag and a value, such as 35=D.` : 'Write at least one tag and value, such as 35=D.');
      return [m[1], m[2].split(',').filter(Boolean)];
    });
    if (!conditions.length) throw new Error('Write at least one tag and value, such as 35=D.');
    return conditions;
  });
}

const fits = (message, rule) => rule.some((conditions) => conditions.every(([tag, values]) => {
  const value = message.tags[tag];
  return value !== undefined && (values.includes('*') || values.includes(value));
}));

// The ID that a request and its answers share, by what kind of request it is.
const LINKS = ['11', '112', '262', '131', '70', '335', '320', '568', '584'];

/** Reads a log once, so that every test can be checked against it. */
export function readCertificationLog(text) {
  const { messages: all } = parseFixFile(text);
  const messages = withoutCopies(all);
  const position = new Map(messages.map((m, i) => [m, i]));
  const byId = new Map();
  const rejects = new Map();
  const push = (map, key, m) => (map.has(key) ? map.get(key).push(m) : map.set(key, [m]));
  for (const m of messages) {
    for (const tag of LINKS) if (m.tags[tag]) push(byId, `${tag}=${m.tags[tag]}`, m);
    if ((m.tags[35] === '3' || m.tags[35] === 'j') && m.tags[45]) push(rejects, m.tags[45], m);
  }
  const orderOf = new Map();
  for (const order of buildOrders(messages)) for (const m of order.messages) orderOf.set(m, order.messages);

  // A length can only be checked on the line as it was written.
  const lines = text.split(/\r\n|\r|\n/);
  const broken = messages.filter((m) => {
    const line = lines[m.lineNumber - 1] ?? '';
    const head = /8=FIXT?\.\d\.\d(?:SP\d)?(.{1,5}?)(?=\d+=)/.exec(line);
    return head && !validateFIXMessage(line.slice(head.index), head[1], { light: true })?.isValid;
  });
  const gaps = buildSessions(messages).flatMap((s) => s.events.filter((e) => e.kind === 'gap'));
  return { total: all.length, messages, position, byId, rejects, orderOf, broken, gaps };
}

/** What the other side sent back for a message, in order. `linked` is false when nothing but the time connects them. */
function answersTo(log, request) {
  const { tags } = request;
  const at = log.position.get(request);
  const later = (m) => log.position.get(m) > at && m.tags[49] === tags[56] && m.tags[56] === tags[49];
  const isOrder = tags[35] === 'D' || tags[35] === 'AB';
  const link = LINKS.find((tag) => tags[tag]);
  const known = isOrder ? log.orderOf.get(request) : link && log.byId.get(`${link}=${tags[link]}`);
  const refused = (log.rejects.get(tags[34]) ?? []).filter(later).slice(0, 1);
  if (!known) return { linked: refused.length > 0, answers: [...log.messages.slice(at + 1, at + 1 + WINDOW).filter(later)], refused };
  return { linked: true, refused, answers: [...new Set([...known.filter(later), ...refused])].sort((a, b) => log.position.get(a) - log.position.get(b)) };
}

const CHECKS = {
  wire: (log) => (log.broken.length ? { status: 'fail', request: log.broken[0], note: `${log.broken.length.toLocaleString('en-US')} of ${log.messages.length.toLocaleString('en-US')} messages have a wrong length or checksum` } : { status: 'pass', note: `${log.messages.length.toLocaleString('en-US')} messages checked` }),
  gaps: (log) => {
    const open = log.gaps.filter((gap) => {
      const { 49: from, 56: to } = gap.message.tags;
      const at = log.position.get(gap.message);
      return !log.messages.some((m, i) => i > at && m.tags[43] === 'Y' && m.tags[49] === from && m.tags[56] === to && Number(m.tags[34]) === gap.first);
    });
    if (open.length) return { status: 'fail', request: open[0].message, note: `${open[0].text}${open.length > 1 ? `, and ${open.length - 1} more` : ''}` };
    return { status: 'pass', note: log.gaps.length ? `${log.gaps.length} filled` : 'No message is missing' };
  },
  rejects: (log) => {
    const found = log.messages.filter((m) => m.tags[35] === '3' || m.tags[35] === 'j');
    return found.length ? { status: 'fail', request: found[0], note: `${found.length} rejected${found[0].tags[58] ? `. The first: ${found[0].tags[58]}` : ''}` } : { status: 'pass', note: 'No rejects' };
  },
};

/** One test against a log: { status: 'pass' | 'fail' | 'missing', note, request, reply }. */
export function runTest(test, log) {
  if (test.check) return CHECKS[test.check](log);
  const send = parseRule(test.send);
  const expect = test.expect ? parseRule(test.expect) : null;
  let tried = 0;
  let first = null; // the first attempt that went wrong
  for (const request of log.messages) {
    if (request.tags[43] === 'Y' || !fits(request, send)) continue;
    if (!expect) return { status: 'pass', request, note: '' };
    tried++;
    const { answers, linked, refused } = answersTo(log, request);
    const reply = answers.find((m) => fits(m, expect));
    if (reply) {
      const [from, to] = [sentAt(request), sentAt(reply)];
      return { status: 'pass', request, reply, note: from !== null && to !== null && to >= from ? `Answered in ${Math.round(to - from).toLocaleString('en-US')} ms` : 'Answered' };
    }
    const other = refused[0] ?? (linked ? answers.at(-1) : undefined);
    if (!first || (first.reply && !other)) first = { request, reply: other };
  }
  if (!tried) return { status: 'missing', note: 'Not in this log' };
  const failed = test.strict === true || (test.strict === 'answered' && !first.reply);
  if (!failed) return { status: 'missing', note: 'Sent, but this answer is not in the log' };
  return { status: 'fail', ...first, note: `${tried > 1 ? `Sent ${tried.toLocaleString('en-US')} times. ` : ''}${first.reply ? `Answered with ${readableName(first.reply)}` : 'Never answered'}` };
}

export const planTests = (plan) => [
  ...plan.custom.map((t) => ({ ...t, group: OWN_GROUP, strict: true, on: true, own: true })),
  ...TESTS,
].map((t) => ({ ...t, required: plan.required[t.id] ?? t.on }));

export function runPlan(plan, log) {
  const rows = planTests(plan).map((test) => ({ ...test, ...runTest(test, log) }));
  const needed = rows.filter((r) => r.required);
  const count = (status) => needed.filter((r) => r.status === status).length;
  return { rows, required: needed.length, passed: count('pass'), failed: count('fail'), missing: count('missing') };
}

/** A plan from a file or the browser's storage, with everything that is not a plan left out. */
export function cleanPlan(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || !(Array.isArray(data.custom) || typeof data.required === 'object')) throw new Error('This file is not a certification plan.');
  const short = (value) => String(value ?? '').trim().slice(0, MAX_TEXT);
  const seen = new Set(TESTS.map((t) => t.id));
  const custom = [];
  for (const t of Array.isArray(data.custom) ? data.custom.slice(0, MAX_CUSTOM) : []) {
    const test = { id: short(t?.id), label: short(t?.label), send: short(t?.send), expect: short(t?.expect) };
    if (!test.id || !test.label || seen.has(test.id)) continue;
    try {
      parseRule(test.send);
      if (test.expect) parseRule(test.expect);
    } catch {
      continue;
    }
    seen.add(test.id);
    custom.push(test);
  }
  const required = Object.fromEntries(Object.entries(data.required ?? {}).filter(([id, on]) => seen.has(id) && typeof on === 'boolean'));
  return { name: short(data.name), required, custom };
}

/** "Execution report: rejected", as people write it. */
export const readableName = (message) => plain(messageName(message));

const RESULTS = { pass: 'Passed', fail: 'Failed', missing: 'Not seen' };
export const resultName = (status) => RESULTS[status];

export function reportCsv({ rows }) {
  const time = (m) => { const t = m && sentAt(m); return t ? new Date(t).toISOString() : ''; };
  const out = [['Group', 'Test', 'Required', 'Result', 'Note', 'Sent', 'Expected answer', 'Line sent', 'Line answered', 'Time sent']];
  for (const r of rows) out.push([r.group, r.label, r.required ? 'Yes' : 'No', RESULTS[r.status], r.note, r.send, r.expect, r.request?.lineNumber, r.reply?.lineNumber, time(r.request)]);
  return out.map((row) => row.map(cell).join(',')).join('\r\n');
}

/** A made-up certification run: most tests pass, a replace is never answered and some are not tried. */
export function sampleCertificationLog() {
  const lines = [];
  const seq = { CLIENT: 0, BROKER: 0 };
  const say = (from, sec, type, rest = '') => {
    const now = new Date(Date.UTC(2026, 5, 15, 9, 30, 0) + sec * 1000);
    const head = `35=${type}|34=${++seq[from]}|49=${from}|56=${from === 'CLIENT' ? 'BROKER' : 'CLIENT'}|52=${fixTimestamp(now)}`;
    const fields = `${head}${rest ? `|${rest}` : ''}`.split('|').map((f) => ({ tag: f.slice(0, f.indexOf('=')), val: f.slice(f.indexOf('=') + 1) }));
    lines.push(buildFixMessage(fields, { beginString: 'FIX.4.4' }).message.replaceAll('\x01', '|'));
  };
  const order = (sec, id, symbol, side, qty, type) => say('CLIENT', sec, 'D', `11=${id}|55=${symbol}|54=${side}|38=${qty}|40=${type}${type === '2' ? '|44=190.5' : ''}|59=0`);
  let execs = 0;
  const report = (sec, id, exec, status, rest) => say('BROKER', sec, '8', `37=B-${id}|11=${id}|17=E-${++execs}|150=${exec}|39=${status}|${rest}`);
  say('CLIENT', 0, 'A', '98=0|108=30');
  say('BROKER', 0.04, 'A', '98=0|108=30');
  order(5, 'T-1', 'AAPL', 1, 100, '2');
  report(5.02, 'T-1', '0', '0', '55=AAPL|54=1|38=100|151=100|14=0|6=0');
  report(6, 'T-1', 'F', '1', '55=AAPL|54=1|38=100|32=40|31=190.5|151=60|14=40|6=190.5');
  report(7, 'T-1', 'F', '2', '55=AAPL|54=1|38=100|32=60|31=190.5|151=0|14=100|6=190.5');
  order(10, 'T-2', 'MSFT', 2, 50, '1');
  report(10.03, 'T-2', '0', '0', '55=MSFT|54=2|38=50|151=50|14=0|6=0');
  say('CLIENT', 12, 'F', '11=T-3|41=T-2|55=MSFT|54=2|38=50');
  say('BROKER', 12.05, '8', '37=B-T-2|11=T-3|41=T-2|17=E-90|150=4|39=4|55=MSFT|54=2|38=50|151=0|14=0|6=0');
  order(15, 'T-4', 'NOPE', 1, 10, '2');
  report(15.02, 'T-4', '8', '8', '55=NOPE|54=1|38=10|151=0|14=0|6=0|58=Unknown symbol');
  order(18, 'T-5', 'IBM', 1, 200, '2');
  report(18.02, 'T-5', '0', '0', '55=IBM|54=1|38=200|151=200|14=0|6=0');
  say('CLIENT', 20, 'G', '11=T-6|41=T-5|55=IBM|54=1|38=300|40=2|44=191');
  say('CLIENT', 30, '1', '112=PING-1');
  say('BROKER', 30.02, '0', '112=PING-1');
  say('CLIENT', 40, '5');
  say('BROKER', 40.02, '5');
  return lines.join('\n');
}
