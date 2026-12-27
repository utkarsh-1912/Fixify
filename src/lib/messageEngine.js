// Builds and checks any FIX message from the version dictionaries. Pure, no UI.

import { FIX_DICTS } from './fixVersions';
import { buildFixMessage, fixTimestamp, SOH } from './fixWire';

export const VERSIONS = ['FIX.4.0', 'FIX.4.1', 'FIX.4.2', 'FIX.4.3', 'FIX.4.4', 'FIX.5.0'];
const HEADER = ['49', '56', '34', '52'];
const FRAME = new Set(['8', '9', '10', '35', ...HEADER]);

/** From 4.3 on the dictionaries leave out shared blocks such as Symbol and OrderQty. */
const hasSharedBlocks = (version) => version >= 'FIX.4.3';
/** FIX 5.0 application messages travel on a FIXT.1.1 session. */
export const beginStringOf = (version) => (version === 'FIX.5.0' ? 'FIXT.1.1' : version);

const INSTRUMENT = ['48', '22', '167', '200', '207'];
const WITH_SYMBOL = new Set(['D', '8', 'F', 'G', 'H', 'S', 'W', 'e', 'f', 's', 't', 'u', 'AB', 'AC', 'AE', 'Q', '7', '6']);
const WITH_QTY = new Set(['D', 'G', 'AB', 'AC']);
const WITH_OPTIONAL_QTY = new Set(['8', 'F', 'S']);

// Repeating groups, which no dictionary lists: [counter, fields of one entry], in message order.
// The first field of an entry leads it. Lists, because objects would sort numeric keys.
const GROUPS = {
  V: [['267', ['269']], ['146', ['55']]],
  W: [['268', ['269', '270', '271']]],
  X: [['268', ['279', '269', '55', '270', '271']]],
  R: [['146', ['55']]],
  B: [['33', ['58']]],
  C: [['33', ['58']]],
  E: [['73', ['11', '67', '55', '54', '38', '40', '44']]],
  AB: [['555', ['600', '623', '624']]],
  AC: [['555', ['600', '623', '624']]],
  s: [['552', ['54', '11', '38']]],
  t: [['552', ['54', '41', '11', '38']]],
  u: [['552', ['54', '41', '11']]],
  AE: [['552', ['54', '37']]],
};
// Messages whose required groups are not covered above.
const NEEDS_OTHER_GROUPS = new Set(['i', 'J', 'AS', 'AK', 'k', 'l', 'm', 'N', 'T', 'AL', 'AM', 'AP', 'AW', 'AY', 'o', 'BC', 'BD', 'BE', 'BL', 'BM', 'BO']);

const cache = new Map();
function dictionary(version) {
  if (!cache.has(version)) {
    const dicts = version === 'FIX.5.0' ? [FIX_DICTS['FIXT.1.1'], FIX_DICTS['FIX.5.0']] : [FIX_DICTS[version]];
    const messages = new Map();
    const fields = new Map();
    for (const d of dicts) {
      d.messages.forEach((m) => messages.set(m.msgtype, m));
      d.fields.forEach((f) => fields.set(String(f.tag), f));
    }
    cache.set(version, { messages, fields });
  }
  return cache.get(version);
}

const spaced = (name) => name.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');

export function listMessages(version) {
  return [...dictionary(version).messages.values()]
    .map((m) => ({ msgType: m.msgtype, name: spaced(m.name), session: m.category === 'admin' || /^[0-5A]$/.test(m.msgtype) }))
    .sort((a, b) => Number(b.session) - Number(a.session) || a.name.localeCompare(b.name));
}

export function fieldInfo(version, tag) {
  const f = dictionary(version).fields.get(String(tag));
  return {
    tag: String(tag),
    name: f?.name ?? `Tag${tag}`,
    type: f?.type ?? 'STRING',
    known: Boolean(f),
    values: (f?.values ?? []).map((v) => ({ value: String(v.enum), label: String(v.description ?? '').replace(/_/g, ' ').toLowerCase() })),
  };
}

/** Body fields of a message: { msgType, name, required, optional, groups, missingGroups } or null. */
export function getSpec(version, msgType) {
  const { messages, fields } = dictionary(version);
  const message = messages.get(msgType);
  if (!message) return null;
  const listed = new Map(message.fields.filter((f) => !FRAME.has(String(f.tag))).map((f) => [String(f.tag), Boolean(f.required)]));
  const groups = (GROUPS[msgType] ?? [])
    .filter(([counter]) => fields.has(counter))
    .map(([counter, tags]) => ({ counter, tags: tags.filter((t) => fields.has(t)) }));
  const add = (tag, required) => {
    if (fields.has(tag) && !listed.has(tag)) listed.set(tag, required);
  };
  if (hasSharedBlocks(version)) {
    if (WITH_SYMBOL.has(msgType)) {
      add('55', true);
      INSTRUMENT.forEach((t) => add(t, false));
    }
    if (WITH_QTY.has(msgType)) add('38', true);
    if (WITH_OPTIONAL_QTY.has(msgType)) add('38', false);
  }
  if (version === 'FIX.5.0' && msgType === 'A') listed.set('1137', true);
  groups.forEach((g) => listed.delete(g.counter));
  const pick = (required) => [...listed].filter(([, r]) => r === required).map(([tag]) => fieldInfo(version, tag));
  return {
    msgType,
    name: spaced(message.name),
    required: pick(true),
    optional: pick(false),
    groups: groups.map((g) => ({ ...fieldInfo(version, g.counter), counter: g.counter, fields: g.tags.map((t) => fieldInfo(version, t)) })),
    missingGroups: NEEDS_OTHER_GROUPS.has(msgType),
  };
}

const SAMPLES = {
  11: 'ORD-1001', 41: 'ORD-1000', 37: 'EX-5001', 17: '9001', 19: '9000', 55: 'AAPL', 65: 'WI', 54: '1', 38: '100', 40: '2', 44: '150.25', 99: '149.00',
  21: '1', 59: '0', 98: '0', 108: '30', 20: '0', 150: '0', 39: '0', 151: '100', 14: '0', 6: '0', 31: '0', 32: '0', 7: '1', 16: '0', 36: '2', 45: '1',
  112: 'TEST-1', 58: 'Test message', 148: 'Test headline', 164: 'EMAIL-1', 147: 'Test subject', 263: '1', 264: '1', 269: '0', 270: '150.25', 271: '100',
  279: '0', 1137: '7', 48: 'US0378331005', 22: '4', 167: 'CS', 207: 'XNAS', 200: '202703', 15: 'USD', 600: 'AAPL', 623: '1', 624: '1', 67: '1', 372: 'D', 380: '0', 553: 'TEST_USER', 1: 'ACC-1',
};

/** A value that fits the field, for prefilled forms. */
export function sampleValue(version, tag, now = new Date()) {
  const { name, type, values } = fieldInfo(version, tag);
  const sample = SAMPLES[tag];
  if (sample !== undefined && (!values.length || values.some((v) => v.value === sample))) return sample;
  if (values.length) return values[0].value;
  const day = fixTimestamp(now).slice(0, 8);
  switch (type) {
    case 'UTCTIMESTAMP': case 'TIME': return fixTimestamp(now);
    case 'TZTIMESTAMP': return `${fixTimestamp(now)}Z`;
    case 'UTCTIMEONLY': return fixTimestamp(now).slice(9);
    case 'TZTIMEONLY': return `${fixTimestamp(now).slice(9, 17)}Z`;
    case 'LOCALMKTDATE': case 'UTCDATE': case 'UTCDATEONLY': case 'DATE': return day;
    case 'MONTHYEAR': case 'MONTH-YEAR': return day.slice(0, 6);
    case 'DAYOFMONTH': case 'DAY-OF-MONTH': return '15';
    case 'BOOLEAN': return 'Y';
    case 'CHAR': case 'INT': case 'SEQNUM': case 'LENGTH': case 'NUMINGROUP': return '1';
    case 'QTY': return '100';
    case 'PRICE': case 'AMT': case 'FLOAT': return '100.00';
    case 'PRICEOFFSET': case 'PERCENTAGE': return '0.01';
    case 'CURRENCY': return 'USD';
    case 'COUNTRY': return 'US';
    case 'EXCHANGE': return 'XNAS';
    default: return `${name}-1`;
  }
}

/** Prefilled values: { values: { tag: value }, groups: { counter: [{ tag: value }] } }. */
export function defaultValues(version, msgType, now = new Date()) {
  const spec = getSpec(version, msgType);
  const sample = (list) => Object.fromEntries(list.map((f) => [f.tag, sampleValue(version, f.tag, now)]));
  const values = sample(spec.required);
  if (values['40'] === '2' && spec.optional.some((f) => f.tag === '44')) values['44'] = sampleValue(version, '44', now);
  const groups = Object.fromEntries(spec.groups.map((g) => [g.counter, [sample(g.fields)]]));
  if (groups['552'] && msgType === 's') groups['552'].push({ ...groups['552'][0], 54: '2', 11: 'ORD-1002' });
  return { values, groups };
}

/**
 * header: { sender, target, seqNum, sendingTime }; values and groups as in defaultValues();
 * extra: [{ tag, val }] appended as typed. Empty values are left out.
 */
export function buildMessage({ version, msgType, header, values = {}, groups = {}, extra = [] }) {
  const spec = getSpec(version, msgType);
  const filled = ([, val]) => val !== undefined && val !== null && String(val) !== '';
  const order = [...(spec?.required ?? []), ...(spec?.optional ?? [])].map((f) => f.tag);
  const rank = (tag) => (order.includes(tag) ? order.indexOf(tag) : order.length);
  const body = Object.entries(values).filter(filled).sort((a, b) => rank(a[0]) - rank(b[0]));
  const grouped = (spec?.groups ?? []).flatMap((g) => {
    const rows = groups[g.counter] ?? [];
    if (!rows.length) return [];
    return [[g.counter, rows.length], ...rows.flatMap((row) => g.fields.map((f) => [f.tag, row[f.tag]]).filter(filled))];
  });
  const fields = [
    ['35', msgType], ['49', header.sender], ['56', header.target], ['34', header.seqNum], ['52', header.sendingTime],
    ...body, ...grouped, ...extra.filter((f) => String(f.tag).trim()).map((f) => [String(f.tag).trim(), f.val]),
  ].map(([tag, val]) => ({ tag: String(tag), val: String(val ?? '') }));
  const beginString = beginStringOf(version);
  const { message, bodyLength, checksum } = buildFixMessage(fields, { beginString });
  return {
    soh: message,
    pipe: message.split(SOH).join('|'),
    bodyLength,
    checksum,
    fields: [{ tag: '8', val: beginString }, { tag: '9', val: String(bodyLength) }, ...fields, { tag: '10', val: checksum }],
  };
}

const TIME = String.raw`([01]\d|2[0-3]):[0-5]\d:([0-5]\d|60)(\.\d{1,9})?`;
const DATE = String.raw`\d{4}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])`;
const NUMBER = [/^-?\d+(\.\d*)?$|^-?\.\d+$/, 'a number'];
const WHOLE = [/^-?\d+$/, 'a whole number'];
const DAY = [new RegExp(`^${DATE}$`), 'a date like 20270115'];
const STAMP = [new RegExp(`^${DATE}-${TIME}$`), 'a UTC time like 20270115-14:30:00.000'];
const FORMATS = {
  INT: WHOLE, SEQNUM: [/^\d+$/, 'a whole number, 0 or more'], LENGTH: [/^\d+$/, 'a whole number, 0 or more'], NUMINGROUP: [/^\d+$/, 'a whole number, 0 or more'],
  QTY: NUMBER, PRICE: NUMBER, AMT: NUMBER, FLOAT: NUMBER, PERCENTAGE: NUMBER, PRICEOFFSET: NUMBER,
  CHAR: [/^.$/s, 'a single character'], BOOLEAN: [/^[YN]$/, 'Y or N'],
  UTCTIMESTAMP: STAMP, TIME: STAMP, LOCALMKTDATE: DAY, UTCDATE: DAY, UTCDATEONLY: DAY, DATE: DAY,
  UTCTIMEONLY: [new RegExp(`^${TIME}$`), 'a time like 14:30:00'],
  CURRENCY: [/^[A-Z]{3}$/, 'a three-letter currency code'], COUNTRY: [/^[A-Z]{2}$/, 'a two-letter country code'],
};
const MULTI = new Set(['MULTIPLEVALUESTRING', 'MULTIPLECHARVALUE', 'MULTIPLESTRINGVALUE']);

/** What is wrong with one value, or null. */
export function valueProblem(version, tag, value) {
  const text = String(value);
  const { type, values } = fieldInfo(version, tag);
  if (text.includes(SOH)) return 'must not contain the field separator';
  if (values.length) {
    const allowed = new Set(values.map((v) => v.value));
    const bad = (MULTI.has(type) ? text.split(' ') : [text]).find((part) => !allowed.has(part));
    // Integer codes of 100 and above are reserved for agreements between firms.
    if (bad !== undefined && !(type === 'INT' && Number(bad) >= 100)) return `"${bad}" is not an allowed value`;
    return null;
  }
  const format = FORMATS[type];
  return format && !format[0].test(text) ? `must be ${format[1]}` : null;
}

const has = (values, tag) => values[tag] !== undefined && String(values[tag]) !== '';

function conditionalProblems(version, msgType, values) {
  const out = [];
  const need = (tag, why) => !has(values, tag) && out.push({ tag, text: why });
  if (['D', 'G', 'AB', 'AC'].includes(msgType)) {
    const type = values['40'];
    if (['2', '4'].includes(type)) need('44', 'A limit order needs a price.');
    if (['3', '4'].includes(type)) need('99', 'A stop order needs a stop price.');
    if (type === '1' && has(values, '44')) out.push({ tag: '44', text: 'A market order must not carry a price.' });
    if (values['59'] === '6' && !has(values, '432') && !has(values, '126')) out.push({ tag: '126', text: 'A good-till-date order needs an expiry date or time.' });
    if (has(values, '38') && Number(values['38']) <= 0) out.push({ tag: '38', text: 'The quantity must be more than zero.' });
  }
  if (has(values, '48') !== has(values, '22')) out.push({ tag: has(values, '48') ? '22' : '48', text: 'A security ID and its source must be sent together.' });
  if (msgType === '8' && has(values, '38') && has(values, '14') && has(values, '151')) {
    const [qty, cum, leaves] = [values['38'], values['14'], values['151']].map(Number);
    const closed = ['3', '4', '8', 'C'].includes(values['39']);
    if (closed ? leaves !== 0 : Math.abs(qty - cum - leaves) > 1e-9) {
      out.push({ tag: '151', text: closed ? 'A closed order must have nothing left open.' : 'Filled and open quantity must add up to the order quantity.' });
    }
  }
  return out;
}

/** Problems with a message, each { tag, text }. An empty list means it passed every check. */
export function checkMessage({ version, msgType, header, values = {}, groups = {}, extra = [] }) {
  const spec = getSpec(version, msgType);
  if (!spec) return [{ tag: '35', text: `${version} has no message type ${msgType}.` }];
  const problems = [];
  const label = (tag) => `${fieldInfo(version, tag).name} (${tag})`;
  const checkValue = (tag, val, where = '') => {
    const p = valueProblem(version, tag, val);
    if (p) problems.push({ tag, text: `${label(tag)}${where} ${p}.` });
  };
  Object.entries({ 49: header.sender, 56: header.target, 34: header.seqNum, 52: header.sendingTime }).forEach(([tag, val]) => {
    if (val === undefined || val === null || String(val) === '') problems.push({ tag, text: `${label(tag)} is required.` });
    else checkValue(tag, val);
  });
  const quantityInstead = has(values, '152') || has(values, '516');
  for (const f of spec.required) {
    if (has(values, f.tag) || (f.tag === '55' && has(values, '48')) || (f.tag === '38' && quantityInstead)) continue;
    problems.push({ tag: f.tag, text: `${label(f.tag)} is required.` });
  }
  Object.entries(values).filter(([tag]) => has(values, tag)).forEach(([tag, val]) => checkValue(tag, val));
  for (const g of spec.groups) {
    const rows = groups[g.counter] ?? [];
    if (!rows.length) problems.push({ tag: g.counter, text: `${label(g.counter)} needs at least one entry.` });
    rows.forEach((row, i) => {
      if (!has(row, g.fields[0].tag)) problems.push({ tag: g.fields[0].tag, text: `Entry ${i + 1} of ${label(g.counter)} must start with ${label(g.fields[0].tag)}.` });
      g.fields.filter((f) => has(row, f.tag)).forEach((f) => checkValue(f.tag, row[f.tag], ` in entry ${i + 1}`));
    });
  }
  const used = new Set(['8', '9', '10', '35', ...HEADER, ...Object.keys(values).filter((t) => has(values, t))]);
  extra.filter((f) => String(f.tag).trim()).forEach((f) => {
    const tag = String(f.tag).trim();
    if (!/^[1-9]\d*$/.test(tag)) problems.push({ tag, text: `"${tag}" is not a tag number.` });
    else if (used.has(tag)) problems.push({ tag, text: `${label(tag)} is already in the message.` });
    else if (String(f.val) === '') problems.push({ tag, text: `${label(tag)} has no value.` });
    else checkValue(tag, f.val);
    used.add(tag);
  });
  return [...problems, ...conditionalProblems(version, msgType, values)];
}
