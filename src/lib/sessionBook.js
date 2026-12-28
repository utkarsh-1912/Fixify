// What a log says about its orders and its sessions: the last state of every order, and what went wrong on the line.

import { parseFixFile } from './fixFileDiff';
import { valueMeaningIn } from './fixVersions';

const REQUESTS = new Set(['D', 'G', 'F', 'AB', 'AC']);
const CLOSED = new Set(['2', '3', '4', '8', 'C']);
const NO_ID = new Set(['', '0', 'NONE', 'UNKNOWN']);
const id = (value) => (value && !NO_ID.has(value.toUpperCase()) ? value : null);
const num = (value) => (value !== undefined && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null);
/** PARTIALLY_FILLED as people write it. */
const plain = (code) => { const words = String(code).replace(/_/g, ' ').toLowerCase(); return words.charAt(0).toUpperCase() + words.slice(1); };
const REQUEST_NAMES = { D: 'New order', G: 'Change request', F: 'Cancel request', AB: 'New multileg order', AC: 'Multileg change request' };
const near = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));

/** SendingTime (52) in milliseconds, or null. */
export function sentAt(message) {
  const m = /^(\d{4})(\d\d)(\d\d)-(\d\d):(\d\d):(\d\d)(?:\.(\d+))?/.exec(message.tags[52] ?? '');
  return m ? Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6]) + Number(`0.${m[7] ?? 0}`) * 1000 : null;
}

/** The same message logged twice, for instance by both sides, is counted once. */
function withoutCopies(messages) {
  const seen = new Set();
  return messages.filter((m) => {
    const key = m.fields.map((f) => f.join('=')).join('\x01');
    return !seen.has(key) && seen.add(key);
  });
}

/** Every order in the log with its last known state, and what does not add up about it. */
export function buildOrders(messages) {
  const orders = [];
  const byId = new Map();
  const keyOf = (m, tag, value) => `${[m.tags[49], m.tags[56]].sort().join('\x01')}\x01${tag}\x01${value}`;
  const find = (m) => {
    const { tags } = m;
    const keys = [['11', id(tags[11])], ['11', id(tags[41])], ['37', id(tags[37])]].filter(([, v]) => v).map(([t, v]) => keyOf(m, t, v));
    if (!keys.length) return null;
    let order = keys.map((k) => byId.get(k)).find(Boolean);
    if (!order) {
      order = { key: orders.length, id: tags[11] || tags[41] || tags[37], brokerId: null, client: null, broker: null, symbol: '', side: '', qty: null, price: null, filled: 0, notional: 0, leaves: null, avgPx: null, status: null, statusCode: null, messages: [], pending: new Map(), execs: new Map(), issues: [], version: m.version };
      orders.push(order);
    }
    for (const k of keys) if (!byId.has(k)) byId.set(k, order);
    return order;
  };

  for (const m of messages) {
    const { tags } = m;
    const type = tags[35];
    if (!REQUESTS.has(type) && type !== '8' && type !== '9') continue;
    const order = find(m);
    if (!order) continue;
    order.messages.push(m);
    order.symbol ||= tags[55] ?? '';
    order.side ||= tags[54] ? plain(valueMeaningIn('54', tags[54], m.version) ?? tags[54]) : '';
    order.brokerId ??= id(tags[37]);
    if (REQUESTS.has(type)) {
      order.client ??= tags[49];
      order.broker ??= tags[56];
      if (type === 'D' || type === 'AB') {
        order.qty = num(tags[38]) ?? order.qty;
        order.price = num(tags[44]) ?? order.price;
      }
      if (tags[43] !== 'Y') order.pending.set(tags[11], m);
      continue;
    }
    order.client ??= tags[56];
    order.broker ??= tags[49];
    order.pending.delete(tags[11]);
    if (type === '9') { // the order itself is unchanged by a refused cancel or change
      order.issues.push({ kind: 'reject', text: `Cancel or change refused${tags[58] ? `: ${tags[58]}` : ''}` });
      continue;
    }
    if (tags[150] === 'I') order.pending.clear(); // a status answer covers what was asked before it
    order.qty = num(tags[38]) ?? order.qty;
    order.price ??= num(tags[44]);
    const wasClosed = CLOSED.has(order.statusCode);
    const exec = tags[150];
    const trade = exec === 'F' || ((exec === '1' || exec === '2' || exec === undefined) && num(tags[32]) > 0);
    const execId = tags[17];
    if (trade && execId && order.execs.has(execId)) {
      if (tags[43] !== 'Y') order.issues.push({ kind: 'duplicate', text: `Fill ${execId} was reported twice` });
    } else if (trade) {
      const fill = { qty: num(tags[32]) ?? 0, px: num(tags[31]) ?? 0 };
      if (execId) order.execs.set(execId, fill);
      order.filled += fill.qty;
      order.notional += fill.qty * fill.px;
      if (wasClosed && order.statusCode !== 'C') order.issues.push({ kind: 'late', text: `Fill ${execId ?? ''} arrived after the order was ${order.status.toLowerCase()}` });
    } else if ((exec === 'H' || exec === 'G') && order.execs.has(tags[19])) { // a fill taken back or corrected
      const old = order.execs.get(tags[19]);
      const now = exec === 'G' ? { qty: num(tags[32]) ?? old.qty, px: num(tags[31]) ?? old.px } : { qty: 0, px: 0 };
      order.filled += now.qty - old.qty;
      order.notional += now.qty * now.px - old.qty * old.px;
      order.execs.delete(tags[19]);
      if (exec === 'G' && execId) order.execs.set(execId, now);
    }
    if (tags[39]) {
      order.statusCode = tags[39];
      order.status = plain(valueMeaningIn('39', tags[39], m.version) ?? tags[39]);
    }
    order.reported = { cum: num(tags[14]) ?? order.reported?.cum ?? null, avg: num(tags[6]) ?? order.reported?.avg ?? null };
    order.leaves = num(tags[151]) ?? order.leaves;
    if (tags[39] === '8') order.issues.push({ kind: 'reject', text: `Rejected${tags[58] ? `: ${tags[58]}` : ''}` });
  }

  return orders.map(({ pending, execs, reported, notional, ...order }) => {
    const issues = [...order.issues];
    for (const m of pending.values()) issues.push({ kind: 'unanswered', text: `${REQUEST_NAMES[m.tags[35]]} ${m.tags[11] ?? ''} has no answer`, message: m });
    // Fills are only added up when the log holds the order from its start; otherwise earlier ones are simply missing.
    const complete = order.messages.some((m) => m.tags[35] === 'D' || m.tags[35] === 'AB');
    const cum = reported?.cum ?? null;
    if (complete && cum !== null && !near(cum, order.filled)) issues.push({ kind: 'quantity', text: `Broker says ${cum} filled, the fills in this log add up to ${order.filled}` });
    const filled = cum ?? order.filled;
    if (order.qty !== null && filled > order.qty && !near(filled, order.qty)) issues.push({ kind: 'overfill', text: `${filled} filled of ${order.qty} ordered` });
    const times = order.messages.map(sentAt).filter((t) => t !== null);
    const closed = CLOSED.has(order.statusCode);
    return {
      ...order,
      issues,
      filled,
      leaves: closed ? 0 : order.leaves ?? (order.qty === null ? null : Math.max(0, order.qty - filled)),
      avgPx: reported?.avg || (order.filled ? notional / order.filled : null),
      status: order.status ?? 'No answer',
      state: order.statusCode === null ? 'unanswered' : order.statusCode === '8' ? 'rejected' : closed ? 'closed' : 'open',
      first: times.length ? times.reduce((a, b) => Math.min(a, b)) : null,
      last: times.length ? times.reduce((a, b) => Math.max(a, b)) : null,
      fills: execs.size,
    };
  });
}

/** Each session (a pair of parties) with its traffic and every problem on the line, in the order they happened. */
export function buildSessions(messages) {
  const sessions = new Map();
  for (const m of messages) {
    const { tags } = m;
    if (!tags[49] || !tags[56]) continue;
    const key = [tags[49], tags[56]].sort().join(' and ');
    let s = sessions.get(key);
    if (!s) sessions.set(key, (s = { key, count: 0, sides: new Map(), events: [], heartbeat: null, first: null, last: null, tests: new Map() }));
    s.count++;
    const time = sentAt(m);
    const add = (kind, severity, text, more) => s.events.push({ kind, severity, text, time, message: m, ...more });
    if (time !== null) {
      s.first = s.first === null ? time : Math.min(s.first, time);
      s.last = s.last === null ? time : Math.max(s.last, time);
    }
    const from = tags[49];
    let side = s.sides.get(from);
    if (!side) s.sides.set(from, (side = { name: from, count: 0, next: null, last: null, missing: 0, up: false }));
    side.count++;
    const type = tags[35];
    const seq = num(tags[34]);
    const resent = tags[43] === 'Y';

    if (type === 'A') {
      const beat = num(tags[108]);
      if (beat !== null) s.heartbeat = beat;
      if (tags[141] === 'Y') side.next = null;
      side.last = null;
      side.up = true;
      add('logon', 'info', `${from} logged on${beat !== null ? `, heartbeat every ${beat} s` : ''}${tags[141] === 'Y' ? ', numbers restart at 1' : ''}`);
    }
    // Half an interval of grace, and at least a second, as FIX allows for transmission.
    if (!resent && time !== null) {
      if (side.last !== null && side.up && s.heartbeat > 0) {
        const quiet = (time - side.last) / 1000;
        if (quiet > s.heartbeat + Math.max(1, s.heartbeat / 2)) add('silence', 'warn', `${from} was silent for ${quiet.toFixed(quiet < 10 ? 1 : 0)} s, although a heartbeat was due every ${s.heartbeat} s`);
      }
      side.last = side.last === null ? time : Math.max(side.last, time);
    }
    if (seq !== null && !resent) {
      if (side.next !== null && seq > side.next) {
        const n = seq - side.next;
        side.missing += n;
        add('gap', 'bad', n === 1 ? `Message ${side.next} from ${from} is missing` : `Messages ${side.next} to ${seq - 1} from ${from} are missing (${n})`, { first: side.next });
      } else if (side.next !== null && seq < side.next && type !== '4' && type !== 'A') add('low', 'bad', `${from} sent number ${seq}, but ${side.next} was due`);
      if (side.next === null || seq >= side.next || type === 'A') side.next = seq + 1;
    }
    if (type === '4') {
      const to = num(tags[36]);
      add('reset', tags[123] === 'Y' ? 'info' : 'warn', tags[123] === 'Y' ? `${from} skipped ahead to ${to ?? '?'} (gap fill)` : `${from} reset its numbers to ${to ?? '?'}`);
      if (to !== null && (side.next === null || to > side.next || tags[123] !== 'Y')) side.next = to;
    }
    if (type === '2') add('resend', 'warn', `${from} asked for messages ${tags[7] ?? '?'} to ${tags[16] === '0' || !tags[16] ? 'the last' : tags[16]} again`);
    if (type === '3' || type === 'j') add('reject', 'bad', `${from} rejected message ${tags[45] ?? '?'}${tags[58] ? `: ${tags[58]}` : ''}`);
    if (type === '1' && tags[112]) s.tests.set(`${from}\x01${tags[112]}`, { from, message: m, time });
    if (type === '0' && tags[112]) s.tests.delete(`${tags[56]}\x01${tags[112]}`);
    if (type === '5') {
      side.up = false;
      add('logout', tags[58] ? 'warn' : 'info', `${from} logged out${tags[58] ? `: ${tags[58]}` : ''}`);
    }
  }
  return [...sessions.values()].map(({ tests, sides, ...s }) => {
    const events = [...s.events];
    for (const t of tests.values()) events.push({ kind: 'test', severity: 'bad', text: `The test request from ${t.from} was never answered`, time: t.time, message: t.message });
    events.sort((a, b) => a.message.lineNumber - b.message.lineNumber);
    return { ...s, events, sides: [...sides.values()], missing: [...sides.values()].reduce((n, x) => n + x.missing, 0), problems: events.filter((e) => e.severity !== 'info').length };
  }).sort((a, b) => b.count - a.count);
}

export function readLog(text) {
  const { messages, otherLines } = parseFixFile(text);
  const unique = withoutCopies(messages);
  return { total: messages.length, copies: messages.length - unique.length, otherLines, orders: buildOrders(unique), sessions: buildSessions(unique) };
}

/** One value of a CSV row. */
export const cell = (value) => {
  const text = String(value ?? '');
  return `"${(/^[=+@\t]|^-(?![\d.]+$)/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};
export function ordersCsv(orders) {
  const rows = [['Order', 'Broker order', 'Client', 'Broker', 'Symbol', 'Side', 'Status', 'Quantity', 'Filled', 'Open', 'Average price', 'First message', 'Last message', 'Problems']];
  for (const o of orders) rows.push([o.id, o.brokerId, o.client, o.broker, o.symbol, o.side, o.status, o.qty, o.filled, o.leaves, o.avgPx, ...[o.first, o.last].map((t) => (t === null ? '' : new Date(t).toISOString())), o.issues.map((i) => i.text).join('; ')]);
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}

/** A made-up morning with one of each: a gap, a silent line, a refused cancel, an unanswered order and a short count. */
export function sampleSessionLog() {
  const lines = [];
  const seq = { DESK: 0, BROKER: 0 };
  const say = (from, sec, type, rest = '', skip = 0) => {
    seq[from] += 1 + skip;
    const t = new Date(Date.UTC(2026, 5, 15, 9, 30, 0) + sec * 1000).toISOString().replace(/-/g, '').replace('T', '-').replace('Z', '');
    lines.push(`8=FIX.4.4|9=0|35=${type}|34=${seq[from]}|49=${from}|56=${from === 'DESK' ? 'BROKER' : 'DESK'}|52=${t}|${rest}${rest ? '|' : ''}10=000|`);
  };
  const report = (sec, order, n, exec, status, rest, skip) => say('BROKER', sec, '8', `37=B-${order}|11=${order}|17=E-${order}-${n}|150=${exec}|39=${status}|${rest}`, skip);
  say('DESK', 0, 'A', '98=0|108=30');
  say('BROKER', 0.05, 'A', '98=0|108=30');
  say('DESK', 5, 'D', '11=ORD-1|55=AAPL|54=1|38=500|40=2|44=190.5');
  report(5.02, 'ORD-1', 1, '0', '0', '55=AAPL|54=1|38=500|151=500|14=0|6=0');
  report(8, 'ORD-1', 2, 'F', '1', '55=AAPL|54=1|38=500|32=200|31=190.5|151=300|14=200|6=190.5');
  report(12, 'ORD-1', 3, 'F', '2', '55=AAPL|54=1|38=500|32=300|31=190.4|151=0|14=500|6=190.44');
  say('DESK', 20, 'D', '11=ORD-2|55=MSFT|54=2|38=100|40=1');
  report(20.03, 'ORD-2', 1, '8', '8', '55=MSFT|54=2|38=100|151=0|14=0|6=0|103=1|58=Unknown symbol for this account');
  say('DESK', 28, 'D', '11=ORD-3|55=TSLA|54=1|38=1000|40=2|44=250');
  report(28.04, 'ORD-3', 1, '0', '0', '55=TSLA|54=1|38=1000|151=1000|14=0|6=0');
  report(35, 'ORD-3', 3, 'F', '1', '55=TSLA|54=1|38=1000|32=300|31=250|151=400|14=600|6=250', 1);
  say('DESK', 36, '2', '7=6|16=0');
  say('DESK', 45, 'F', '11=ORD-4|41=ORD-3|55=TSLA|54=1|38=1000');
  say('BROKER', 45.1, '9', '37=B-ORD-3|11=ORD-4|41=ORD-3|39=1|434=1|102=0|58=Too late to cancel');
  say('DESK', 50, 'D', '11=ORD-5|55=NVDA|54=1|38=50|40=1');
  say('DESK', 80, '1', '112=PING-1');
  say('BROKER', 140, '0');
  say('DESK', 141, '5', '58=No heartbeat from BROKER');
  return lines.join('\n');
}
