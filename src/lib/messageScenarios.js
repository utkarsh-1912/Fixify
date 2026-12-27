// Whole order conversations, and messages broken on purpose. Pure, no UI.

import { buildMessage, checkMessage, defaultValues, fieldInfo, getSpec } from './messageEngine';
import { buildFixMessage, fixTimestamp, SOH } from './fixWire';

export const SCENARIOS = [
  { id: 'session', label: 'Session check', desc: 'Logon, heartbeat, test request, logout' },
  { id: 'fill', label: 'New order to filled', desc: 'Accepted, partly filled, filled' },
  { id: 'cancel', label: 'Order cancelled', desc: 'Partly filled, then the rest is cancelled' },
  { id: 'replace', label: 'Order replaced', desc: 'Quantity and price changed, then filled' },
  { id: 'reject', label: 'Order rejected', desc: 'The broker refuses the order' },
  { id: 'too-late', label: 'Cancel too late', desc: 'The order fills before the cancel arrives' },
];

const money = (n) => String(Number(n.toFixed(6)));

/**
 * options: { version, client, broker, symbol, side, qty, price, start, stepMs }.
 * Returns [{ from: 'client' | 'broker', label, msgType, message, problems }].
 */
export function buildScenario(id, options = {}) {
  const { version = 'FIX.4.4', client = 'CLIENT', broker = 'BROKER', symbol = 'AAPL', side = '1', start = new Date(), stepMs = 25 } = options;
  const qty = Number(options.qty ?? 100);
  const price = Number(options.price ?? 150.25);
  if (!SCENARIOS.some((s) => s.id === id)) throw new Error(`Unknown scenario: ${id}`);
  if (!Number.isInteger(qty) || qty < 2) throw new Error('The quantity must be a whole number of at least 2.');
  if (!Number.isFinite(price) || price <= 0) throw new Error('The price must be more than zero.');

  const out = [];
  const seq = { client: 1, broker: 1 };
  let execs = 0;
  const send = (from, msgType, label, values) => {
    const now = new Date(start.getTime() + out.length * stepMs);
    const spec = getSpec(version, msgType);
    const known = new Set([...spec.required, ...spec.optional].map((f) => f.tag));
    const all = { ...defaultValues(version, msgType, now).values, ...values };
    if (known.has('60')) all['60'] = fixTimestamp(now);
    const kept = Object.fromEntries(Object.entries(all).filter(([tag, v]) => known.has(tag) && v !== undefined));
    const input = {
      version, msgType, values: kept,
      header: {
        sender: from === 'client' ? client : broker, target: from === 'client' ? broker : client,
        seqNum: seq[from]++, sendingTime: fixTimestamp(now),
      },
    };
    out.push({ from, label, msgType, message: buildMessage(input).soh, problems: checkMessage(input) });
  };

  const modern = version >= 'FIX.4.3'; // from 4.3 every fill is ExecType F, and a replaced order goes back to New
  const order = { 11: 'ORD-1001', 55: symbol, 54: side, 38: qty, 40: '2', 44: money(price), 59: '0', 21: '1' };
  const report = (label, o, state) => {
    execs += 1;
    const { status, type = status, cum = 0, avg = 0, last = 0, closed = false, ...more } = state;
    send('broker', '8', label, {
      37: 'EX-5001', 11: o['11'], 17: 9000 + execs, 20: '0', 150: type, 39: status, 55: symbol, 54: side, 38: o['38'], 40: '2', 44: o['44'],
      32: last, 31: last ? o['44'] : '0', 151: closed ? 0 : o['38'] - cum, 14: cum, 6: money(avg), ...more,
    });
  };
  const partly = Math.floor(qty / 2);
  const newOrder = () => send('client', 'D', 'New order', order);
  const accept = () => report('Accepted', order, { status: '0' });
  const partFill = () => report('Partly filled', order, { status: '1', type: modern ? 'F' : '1', cum: partly, last: partly, avg: price });
  const fill = (o, cum, last, avg) => report('Filled', o, { status: '2', type: modern ? 'F' : '2', cum, last, avg });
  const cancel = { 11: 'ORD-1002', 41: 'ORD-1001', 37: undefined, 55: symbol, 54: side, 38: qty };

  if (id === 'session') {
    send('client', 'A', 'Logon', {});
    send('broker', 'A', 'Logon accepted', {});
    send('broker', '0', 'Heartbeat', {});
    send('client', '1', 'Test request', { 112: 'TEST-1' });
    send('broker', '0', 'Heartbeat in reply', { 112: 'TEST-1' });
    send('client', '5', 'Logout', {});
    send('broker', '5', 'Logout confirmed', {});
    return out;
  }
  newOrder();
  if (id === 'reject') {
    report('Rejected', order, { status: '8', closed: true, 103: '0', 58: 'Order refused by broker' });
    return out;
  }
  accept();
  if (id === 'fill') {
    partFill();
    fill(order, qty, qty - partly, price);
  } else if (id === 'cancel') {
    partFill();
    send('client', 'F', 'Cancel request', { ...cancel, 125: 'F' });
    report('Cancelled', { ...order, 11: 'ORD-1002' }, { status: '4', cum: partly, avg: price, closed: true, 41: 'ORD-1001' });
  } else if (id === 'replace') {
    const changed = { ...order, 11: 'ORD-1002', 38: qty * 2, 44: money(price + 0.05) };
    send('client', 'G', 'Replace request', { ...changed, 41: 'ORD-1001', 37: undefined });
    report('Replaced', changed, { status: modern ? '0' : '5', type: '5', 41: 'ORD-1001' });
    fill(changed, qty * 2, qty * 2, price + 0.05);
  } else {
    send('client', 'F', 'Cancel request', { ...cancel, 125: 'F' });
    fill(order, qty, qty, price);
    send('broker', '9', 'Cancel rejected', { 37: 'EX-5001', 11: 'ORD-1002', 41: 'ORD-1001', 39: '2', 434: '1', 102: '0', 58: 'Too late to cancel' });
  }
  return out;
}

export const FAULTS = [
  { id: 'checksum', label: 'Wrong checksum', expect: 'The receiver ignores the message, then asks for it again when the next one arrives.' },
  { id: 'length', label: 'Wrong body length', expect: 'The receiver ignores the message as garbled.' },
  { id: 'missing', label: 'Required field missing', expect: 'Reject with reason 1 (required tag missing).' },
  { id: 'value', label: 'Value not allowed', expect: 'Reject with reason 5 (value is incorrect).' },
  { id: 'time', label: 'Badly formatted time', expect: 'Reject with reason 6 (incorrect data format).' },
  { id: 'duplicate', label: 'Field sent twice', expect: 'Reject with reason 13 (tag appears more than once).' },
  { id: 'empty', label: 'Field without a value', expect: 'Reject with reason 4 (tag without a value).' },
];

/** Breaks one thing in an SOH message. Returns { message, tag } or null when the message has nothing to break that way. */
export function applyFault(message, id, version) {
  const fields = message.split(SOH).filter(Boolean).map((part) => {
    const at = part.indexOf('=');
    return { tag: part.slice(0, at), val: part.slice(at + 1) };
  });
  const rebuild = (list) => buildFixMessage(list).message;
  const msgType = fields.find((f) => f.tag === '35')?.val;
  if (id === 'checksum') {
    const sum = fields.at(-1).val;
    return { tag: '10', message: message.replace(/10=\d{3}\x01$/, `10=${String((Number(sum) + 1) % 256).padStart(3, '0')}${SOH}`) };
  }
  if (id === 'length') {
    const length = Number(fields.find((f) => f.tag === '9').val) + 1;
    const head = buildFixMessage(fields).message.replace(/\x019=\d+\x01/, `${SOH}9=${length}${SOH}`);
    // The checksum must stay right, so that the length is the only fault.
    const partial = head.replace(/10=\d{3}\x01$/, '');
    const sum = new TextEncoder().encode(partial).reduce((a, b) => a + b, 0) % 256;
    return { tag: '9', message: `${partial}10=${String(sum).padStart(3, '0')}${SOH}` };
  }
  const required = new Set((getSpec(version, msgType)?.required ?? []).map((f) => f.tag));
  const inBody = (f) => !['8', '9', '10', '35', '49', '56', '34', '52'].includes(f.tag);
  const target = {
    missing: (f) => inBody(f) && required.has(f.tag),
    value: (f) => inBody(f) && fieldInfo(version, f.tag).values.length > 0,
    time: (f) => f.tag === '52',
    duplicate: inBody,
    empty: inBody,
  }[id];
  const index = fields.findIndex(target);
  if (index < 0) return null;
  const { tag, val } = fields[index];
  const swap = (v) => rebuild(fields.map((f, i) => (i === index ? { tag, val: v } : f)));
  if (id === 'missing') return { tag, message: rebuild(fields.filter((_, i) => i !== index)) };
  if (id === 'value') return { tag, message: swap('~') };
  if (id === 'time') return { tag, message: swap(val.replace('-', ' ')) };
  if (id === 'empty') return { tag, message: swap('') };
  return { tag, message: rebuild([...fields.slice(0, index + 1), fields[index], ...fields.slice(index + 1)]) };
}
