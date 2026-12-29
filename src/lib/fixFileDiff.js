// Comparing two files of FIX messages, order by order.

import { alignValues } from './compareEngine';
import { matchSequences, splitLines } from './textDiff';
import { tagNameIn, valueMeaningIn } from './fixVersions';

// The separator is whatever stands between BeginString and the next field, so each file may use its own.
const HEADER = /8=(FIXT?\.\d\.\d(?:SP\d)?)(.{1,5}?)(?=\d+=)/;
const SESSION_TYPES = new Set(['0', '1', '2', '3', '4', '5', 'A']);
const NO_ID = new Set(['', '0', 'NONE', 'UNKNOWN']);

export const MODES = {
  // The same traffic recorded twice: nothing should differ. Length and checksum follow from the rest.
  session: { ignore: ['9', '10'] },
  // Two runs of the same scenario: times, sequence numbers and generated ids always differ.
  behaviour: { ignore: ['9', '10', '11', '17', '34', '37', '41', '43', '52', '60', '97', '122', '198', '526'] },
};

export const looksLikeFix = (text) => text.slice(0, 200_000).split('\n', 500).some((line) => HEADER.test(line));

function parseMessage(line, lineNumber) {
  const header = HEADER.exec(line);
  if (!header) return null;
  const fields = [];
  const tags = {}; // first value of each tag
  for (const part of line.slice(header.index).split(header[2])) {
    const eq = part.indexOf('=');
    if (eq < 1) continue;
    const tag = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    fields.push([tag, val]);
    tags[tag] ??= val;
  }
  return { lineNumber, fields, tags, version: header[1] };
}

export function parseFixFile(text) {
  const messages = [];
  let otherLines = 0;
  splitLines(text).forEach((line, i) => {
    const message = parseMessage(line, i + 1);
    if (message) messages.push(message);
    else if (line.trim()) otherLines++;
  });
  return { messages, otherLines };
}

/** The message with standard separators, for the field-by-field view. */
export const toWire = (message) => (message ? message.fields.map((f) => f.join('=')).join('\x01') + '\x01' : '');

/** Assigns every message to an order, following replaces (41 -> 11) and the broker's OrderID. */
function groupOrders(messages) {
  const byId = new Map();
  const orders = [];
  const orderOf = new Map();
  const special = new Map();
  for (const message of messages) {
    const { 11: clOrdId, 41: origId, 37: orderId, 35: type } = message.tags;
    const ids = [origId && `c${origId}`, clOrdId && `c${clOrdId}`, orderId && `o${orderId}`].filter((id) => id && !NO_ID.has(id.slice(1).toUpperCase()));
    let order = ids.map((id) => byId.get(id)).find(Boolean);
    if (!ids.length) {
      const kind = SESSION_TYPES.has(type) ? 'session' : `type ${type}`;
      order = special.get(kind);
      if (!order) {
        order = { id: kind, kind: SESSION_TYPES.has(type) ? 'session' : 'other', messages: [], type };
        special.set(kind, order);
      }
    } else if (!order) {
      order = { id: clOrdId || origId || orderId, kind: 'order', messages: [] };
      orders.push(order);
    }
    ids.forEach((id) => byId.set(id, byId.get(id) ?? order));
    order.messages.push(message);
    orderOf.set(message, order);
    for (const [name, tag] of [['symbol', '55'], ['side', '54'], ['qty', '38'], ['price', '44'], ['ordType', '40']]) order[name] ??= message.tags[tag];
  }
  return { groups: [...orders, ...special.values()], orderOf };
}

/** Fields whose values differ. Repeating-group entries are lined up first, and values only in another order are one field. */
function changedFields(m1, m2, ignore) {
  const index = ({ fields }) => {
    const map = new Map();
    for (const [tag, val] of fields) if (!ignore.has(tag)) { if (!map.has(tag)) map.set(tag, []); map.get(tag).push(val); }
    return map;
  };
  const [f1, f2] = [index(m1), index(m2)];
  const changed = [];
  for (const tag of new Set([...f1.keys(), ...f2.keys()])) {
    const [v1, v2] = [f1.get(tag) ?? [], f2.get(tag) ?? []];
    if (v1.length === v2.length && v1.every((v, i) => v === v2[i])) continue;
    const found = alignValues(v1, v2).filter((f) => f.status !== 'match');
    for (const f of found) if (f.status !== 'moved') changed.push({ tag, val1: v1[f.pos1] ?? null, val2: v2[f.pos2] ?? null });
    if (found.length && found.every((f) => f.status === 'moved')) changed.push({ tag, val1: v1.join(', '), val2: v2.join(', ') });
  }
  return changed;
}

/** Both lists merged in file order. `partner` maps a message of the first list to one of the second. */
function mergeItems(list1, list2, partner, ignore) {
  const taken = new Set(partner.values());
  const position = new Map(list2.map((m, i) => [m, i]));
  const items = [];
  let next = 0;
  const flush = (end) => {
    for (; next < end; next++) if (!taken.has(list2[next])) items.push({ status: 'only2', m1: null, m2: list2[next], fields: [] });
  };
  for (const m1 of list1) {
    const m2 = partner.get(m1);
    if (!m2) {
      items.push({ status: 'only1', m1, m2: null, fields: [] });
      continue;
    }
    flush(position.get(m2));
    const fields = changedFields(m1, m2, ignore);
    items.push({ status: fields.length ? 'changed' : 'same', m1, m2, fields });
  }
  flush(list2.length);
  return items;
}

/** Pairs items of two lists that share a key, in order of appearance, leaving out those already in `partner`. */
function pairByKey(list1, list2, keyOf, partner, onPair) {
  const taken = new Set(partner.values());
  const waiting = new Map();
  const add = (map, key, item) => (map.has(key) ? map.get(key).push(item) : map.set(key, [item]));
  for (const item of list2) if (!taken.has(item)) add(waiting, keyOf(item), item);
  const asking = new Map();
  for (const item of list1) if (!partner.has(item)) add(asking, keyOf(item), item);
  for (const [key, items] of asking) {
    const others = waiting.get(key) ?? [];
    items.slice(0, others.length).forEach((item, i) => {
      partner.set(item, others[i]);
      onPair?.(item, items.length > 1 || others.length > 1);
    });
  }
}

const sequenceKey = ({ tags, fields }) => (tags[34] ? [tags[49], tags[56], tags[34]].join('\x01') : fields.join('\x01'));
const exactKey = (m) => `${sequenceKey(m)}\x01${m.tags[52]}`;

const describe = (group, order, how, items, order2) => {
  const pick = (name) => order?.[name] ?? order2?.[name];
  const { id, kind, type } = order ?? order2;
  const other = order && order2 && order.id !== order2.id ? order2.id : null;
  return { key: group, id, otherId: other, kind, type, how, symbol: pick('symbol'), side: pick('side'), qty: pick('qty'), items, different: items.filter((i) => i.status !== 'same').length };
};

function compareSessions(file1, file2, ignore) {
  const partner = new Map();
  pairByKey(file1, file2, exactKey, partner); // sequence numbers restart, so the time decides first
  pairByKey(file1, file2, sequenceKey, partner);
  const [orders1, orders2] = [groupOrders(file1), groupOrders(file2)];
  // An order of file 2 belongs to the order of file 1 that its messages were paired with.
  const known = new Map(orders1.groups.map((o) => [o.kind + o.id, o]));
  const counterpart = new Map(orders2.groups.map((o) => [o, known.get(o.kind + o.id) ?? o]));
  for (const [m1, m2] of partner) counterpart.set(orders2.orderOf.get(m2), orders1.orderOf.get(m1));

  const groups = new Map(orders1.groups.map((o) => [o, []]));
  for (const item of mergeItems(file1, file2, partner, ignore)) {
    const order = item.m1 ? orders1.orderOf.get(item.m1) : counterpart.get(orders2.orderOf.get(item.m2));
    if (!groups.has(order)) groups.set(order, []);
    groups.get(order).push(item);
  }
  return [...groups].map(([order, items], i) => describe(i, order, 'id', items));
}

function compareRuns(file1, file2, ignore) {
  const [groups1, groups2] = [groupOrders(file1).groups, groupOrders(file2).groups];
  const partner = new Map();
  const how = new Map();
  const [orders1, orders2] = [groups1, groups2].map((g) => g.filter((o) => o.kind === 'order'));
  pairByKey(groups1, groups2, (o) => o.kind + o.id, partner, (o) => how.set(o, 'id'));
  pairByKey(orders1, orders2, (o) => [o.symbol, o.side, o.qty, o.price, o.ordType].join('\x01'), partner, (o, unsure) => how.set(o, unsure ? 'guess' : 'details'));
  pairByKey(orders1, orders2, (o) => [o.symbol, o.side].join('\x01'), partner, (o) => how.set(o, 'guess'));

  const taken = new Set(partner.values());
  const step = ({ tags }) => [tags[35], tags[150], tags[39]].join('\x01');
  const result = groups1.map((order) => {
    const other = partner.get(order);
    const pairs = new Map();
    if (other) {
      const match = matchSequences(order.messages.map(step), other.messages.map(step));
      let [i, j] = [0, 0];
      for (let end = 0; end <= match.length; end++) {
        if (end < match.length && match[end] < 0) continue;
        const endJ = end < match.length ? match[end] : other.messages.length;
        // Left over between two matched steps: the same kind of message with another outcome.
        const gap = new Map();
        if (i < end && j < endJ) pairByKey(order.messages.slice(i, end), other.messages.slice(j, endJ), (m) => m.tags[35], gap);
        gap.forEach((m2, m1) => pairs.set(m1, m2));
        if (end < match.length) pairs.set(order.messages[end], other.messages[endJ]);
        [i, j] = [end + 1, endJ + 1];
      }
    }
    return { order, other, items: mergeItems(order.messages, other?.messages ?? [], pairs, ignore) };
  });
  for (const other of groups2) if (!taken.has(other)) result.push({ other, items: mergeItems([], other.messages, new Map(), ignore) });
  // Heartbeats and the like depend on timing, not on behaviour.
  return result
    .filter(({ order, other }) => (order ?? other).kind !== 'session')
    .map(({ order, other, items }, i) => describe(i, order, order && other ? how.get(order) : null, items, other));
}

/** Two recordings of one session share message times; two runs of a scenario do not. */
export function suggestMode(file1, file2) {
  const keys = new Set(file2.messages.map(exactKey));
  const shared = file1.messages.filter((m) => m.tags[34] && keys.has(exactKey(m))).length;
  return shared >= 0.3 * Math.min(file1.messages.length, file2.messages.length) ? 'session' : 'behaviour';
}

export function compareFixFiles(file1, file2, mode, ignoreTags = MODES[mode].ignore) {
  const groups = (mode === 'session' ? compareSessions : compareRuns)(file1.messages, file2.messages, new Set(ignoreTags));
  const totals = { same: 0, changed: 0, only1: 0, only2: 0 };
  // Differences the ignored tags hide are counted, so "no differences" never passes for "identical".
  const hiddenTags = {};
  let hidden = 0;
  for (const { items } of groups) {
    for (const { status, m1, m2 } of items) {
      totals[status]++;
      if (status !== 'same') continue;
      const tags = new Set(changedFields(m1, m2, new Set()).map((f) => f.tag));
      if (tags.size) hidden++;
      for (const tag of tags) hiddenTags[tag] = (hiddenTags[tag] || 0) + 1;
    }
  }
  const compared = totals.same + totals.changed + totals.only1 + totals.only2 + totals.same + totals.changed;
  return { groups, totals, hidden, hiddenTags, leftOut: file1.messages.length + file2.messages.length - compared };
}

export const messageName = ({ tags, version }) => {
  const type = valueMeaningIn('35', tags[35], version) ?? '?';
  return tags[35] === '8' && tags[150] ? `${type}: ${valueMeaningIn('150', tags[150], version)}` : type;
};

// Quoted, and never starting with a character that makes a spreadsheet run the text as a formula.
const cell = (value) => {
  const text = String(value ?? '');
  return `"${(/^[=+@\t]|^-(?![\d.]+$)/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};

/** One line per difference. */
export function differencesCsv(groups) {
  const rows = [['Order', 'Order in file 2', 'Symbol', 'Message', 'Difference', 'Line in file 1', 'Line in file 2', 'Tag', 'Field', 'File 1', 'File 2']];
  for (const group of groups) {
    for (const { status, m1, m2, fields } of group.items) {
      if (status === 'same') continue;
      const m = m1 ?? m2;
      const start = [group.id, group.otherId ?? group.id, group.symbol, messageName(m)];
      const lines = [m1?.lineNumber, m2?.lineNumber];
      if (status !== 'changed') rows.push([...start, status === 'only1' ? 'Only in file 1' : 'Only in file 2', ...lines, '', '', '', '']);
      for (const f of fields) rows.push([...start, 'Value differs', ...lines, f.tag, tagNameIn(f.tag, m.version), f.val1, f.val2]);
    }
  }
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}
