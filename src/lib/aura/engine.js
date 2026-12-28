import descriptions from '@/data/fix-description.json';
import { FIX_TAGS, FIX_VALUES } from '@/lib/fixTags';
import { fieldInfo, getSpec, listMessages } from '@/lib/messageEngine';
import { EXCHANGE_KNOWLEDGEBASE, MARKETS, formatCountdown, formatHourDecimal, getMarketStatus } from '@/lib/marketHours';
import { COMMON, FILLER, readQuestion, splitName, squash, stem } from './words';
import { CODE_ADVICE, MESSAGE_NOTES, NEEDED_WHEN, TOPICS } from './topics';

/**
 * AURA's own answers, without an AI service. A question is matched on whole words against topics, fields, values,
 * messages and exchanges. When nothing fits it says so, instead of listing every field that shares some letters.
 *
 * answerQuestion(text, { previous, now }) -> { answer, related, subject, known }
 */

const VERSION = 'FIX.4.4';
const DESCRIPTIONS = new Map(descriptions.FIX_Tags_Description.map((d) => [String(d.tag), d]));
// Two entries of the description file are wrong.
DESCRIPTIONS.set('6', { description: 'The **average price** of everything filled on this order so far. It changes with each new fill.', note: 'Sent on Execution Reports (`35=8`). For the price of one fill only, use LastPx (31).' });
DESCRIPTIONS.set('434', { description: 'Says what an Order Cancel Reject (`35=9`) is answering.', note: '`1` an Order Cancel Request (`35=F`), `2` an Order Cancel/Replace Request (`35=G`).' });

const FIELDS = new Map(Object.entries(FIX_TAGS).map(([tag, name]) => [squash(name), tag]));
const ALIASES = { averagefillprice: '6', averageprice: '6', ordertype: '40', orderstatus: '39', ordertyp: '40', tif: '59', timeinforce: '59', limitprice: '44', stopprice: '99', stoppx: '99', messagetype: '35', sequencenumber: '34', orderquantity: '38', ordersize: '38', executiontype: '150', executionid: '17', clientorderid: '11', brokerorderid: '37', rejectreason: '103', ticker: '55', settlementdate: '64', settledate: '64', shortlocate: '114', heartbeatinterval: '108', cumulativequantity: '14', remainingquantity: '151', lastprice: '31', lastquantity: '32', senderid: '49', targetid: '56' };
for (const [name, tag] of Object.entries(ALIASES)) if (!FIELDS.has(name)) FIELDS.set(name, tag);

const MESSAGES = listMessages(VERSION).map((m) => ({ ...m, stems: readQuestion(m.name).stems }));
MESSAGES.push({ msgType: 'D', name: 'New Order Single', stems: ['new', 'order'] }, { msgType: '4', name: 'Sequence Reset', stems: ['sequence', 'reset'] });

// Values people ask for by name, most asked first.
const NAMED_VALUES = ['59', '40', '54', '39', '150', '103', '373', '102', '269', '18', '21', '63', '167', '380'].flatMap((tag) => Object.entries(FIX_VALUES[tag] ?? {}).map(([value, label]) => ({
  tag, value, label, stems: readQuestion(label).stems.filter((s) => s !== 'or' && s !== 'the'),
})));
const SHORT_NAMES = { gtc: ['59', '1'], ioc: ['59', '3'], fok: ['59', '4'], gtd: ['59', '6'], gtx: ['59', '5'], moc: ['40', '5'], loc: ['40', 'B'], day: ['59', '0'] };

const REQUIRED_IN = new Map();
for (const m of listMessages(VERSION)) {
  for (const f of getSpec(VERSION, m.msgType).required) REQUIRED_IN.set(f.tag, [...(REQUIRED_IN.get(f.tag) ?? []), m]);
}
const BUSIEST = ['D', '8', 'F', 'G', '9', 'A', 'V', 'J'];
const byUse = (a, b) => (BUSIEST.indexOf(a.msgType) + 1 || 99) - (BUSIEST.indexOf(b.msgType) + 1 || 99);

const code = (text) => `\`${text}\``;
const has = (words, ...list) => list.some((w) => words.includes(w));
const nameOf = (tag) => FIX_TAGS[tag];
const fieldTitle = (tag) => `**${nameOf(tag)} (tag ${tag})**`;
const messageName = (m) => (typeof m === 'string' ? FIX_VALUES[35][m] ?? m : m.name);

/* ── Fields and values ─────────────────────────────────────────────── */

function valueLines(tag, limit) {
  const all = Object.entries(FIX_VALUES[tag] ?? {});
  const lines = all.slice(0, limit).map(([v, label]) => `- ${code(v)} ${label}`);
  if (all.length > limit) lines.push(`- and ${all.length - limit} more`);
  return lines.join('\n');
}

function requiredText(tag) {
  const names = [...(REQUIRED_IN.get(tag) ?? [])].sort(byUse).map((m) => `${m.name} (${code(`35=${m.msgType}`)})`);
  const lines = [];
  if (NEEDED_WHEN[tag]) lines.push(NEEDED_WHEN[tag]);
  if (['8', '9', '35', '49', '56', '34', '52', '10'].includes(tag)) lines.push('Required in **every** message.');
  else if (names.length) lines.push(`Always required in: ${names.slice(0, 6).join(', ')}${names.length > 6 ? ` and ${names.length - 6} more` : ''}.`);
  else if (!NEEDED_WHEN[tag]) lines.push('The FIX 4.4 dictionary does not require it in any message. A counterparty can still ask for it in its own rules.');
  return lines.join(' ');
}

function fieldAnswer(tag, words) {
  const name = nameOf(tag);
  const info = DESCRIPTIONS.get(tag);
  const values = Object.keys(FIX_VALUES[tag] ?? {});
  const related = [];
  let answer;
  if (values.length && has(words, 'value', 'enum', 'list', 'code', 'allowed', 'allow', 'possible', 'option')) {
    answer = `${fieldTitle(tag)} can be:\n\n${valueLines(tag, 40)}`;
    related.push(`What is ${name}?`);
  } else if (has(words, 'require', 'optional')) {
    answer = `${fieldTitle(tag)}: ${requiredText(tag)}`;
    related.push(`What is ${name}?`);
  } else {
    const type = fieldInfo(VERSION, tag);
    answer = `${fieldTitle(tag)}: ${lowerFirst(info?.description ?? 'a standard FIX field. I have no longer description for it.')}`;
    if (info?.note) answer += `\n\n${info.note}`;
    if (values.length) answer += `\n\nCommon values:\n${valueLines(tag, 6)}`;
    answer += `\n\n${requiredText(tag)}${type.known ? ` Format: ${code(type.type)}.` : ''}`;
    if (values.length > 6) related.push(`List all values of tag ${tag}`);
    related.push(`When is ${name} required?`);
  }
  return { answer, related, subject: name };
}
const lowerFirst = (text) => (/^(A|An|The|Indicates|Defines|Specifies|Identifies|Used|Says)\b/.test(text) ? text[0].toLowerCase() + text.slice(1) : text);

function valueAnswer(tag, value) {
  const label = FIX_VALUES[tag]?.[value];
  const pair = `${tag}=${value}`;
  if (tag === '35' && label) return messageAnswer(value, []);
  if (!label) {
    const known = Object.keys(FIX_VALUES[tag] ?? {}).length > 0;
    return {
      answer: known
        ? `${code(pair)}: ${code(value)} is not a standard value of ${fieldTitle(tag)}. The counterparty may define it itself. The standard values are:\n\n${valueLines(tag, 12)}`
        : `${code(pair)} sets ${fieldTitle(tag)} to ${code(value)}.\n\n${DESCRIPTIONS.get(tag)?.description ?? ''}`.trim(),
      related: [`What is ${nameOf(tag)}?`], subject: nameOf(tag),
    };
  }
  const note = CODE_ADVICE[pair] ?? VALUE_NOTES[pair];
  return {
    answer: `${code(pair)} means **${label}**. Tag ${tag} is ${nameOf(tag)}.${note ? `\n\n${note}` : `\n\n${DESCRIPTIONS.get(tag)?.description ?? ''}`}`.trim(),
    related: [`List all values of tag ${tag}`, `What is ${nameOf(tag)}?`], subject: nameOf(tag),
  };
}
const VALUE_NOTES = {
  '59=0': 'The order is good for today only. Anything unfilled at the close expires.',
  '59=1': 'The order stays open until it fills or you cancel it. Brokers usually set a longest life, often 30 to 90 days.',
  '59=2': 'The order takes part in the opening auction only.',
  '59=3': 'IOC: fill what is possible at once and cancel the rest. Partial fills are allowed.',
  '59=4': 'FOK: fill the whole order at once, or cancel all of it.',
  '59=6': 'GTD: open until the date in ExpireDate (432) or the time in ExpireTime (126).',
  '59=7': 'The order takes part in the closing auction only.',
  '54=5': 'Selling shares you do not own yet. US orders usually need a locate: LocateReqd (114) says whether the broker must find the shares.',
  '54=6': 'A short sale that is exempt from the short sale price rule.',
  '40=1': 'Trade at the best price available now. Do not send Price (44). It fills quickly, but the price is not guaranteed.',
  '40=2': 'Trade at Price (44) or better. The price is protected, but the order may not fill.',
  '40=3': 'Becomes a market order when the market reaches StopPx (99).',
  '40=4': 'Becomes a limit order at Price (44) when the market reaches StopPx (99). Send both.',
  '40=P': 'The price follows a reference, such as the best bid or the midpoint. The offset goes in the peg fields.',
  '39=0': 'The order is accepted and working. Nothing has filled yet.',
  '39=1': 'Some of the order has filled. LeavesQty (151) is what is still open, CumQty (14) is what has filled.',
  '39=2': 'The whole order has filled. LeavesQty (151) is 0.',
  '39=3': 'No more fills will come today. What happens to the rest depends on TimeInForce (59).',
  '39=4': 'The rest of the order is canceled. Any earlier fills still stand; see CumQty (14).',
  '39=6': 'The cancel is being processed. The order can still fill until you see 39=4.',
  '39=8': 'The order was refused. The reason is in OrdRejReason (103) and Text (58).',
  '39=A': 'The order was received, but it is not working on the market yet.',
  '39=E': 'The change is being processed. The old terms apply until it is confirmed.',
  '150=F': 'A fill, partial or full. OrdStatus (39) says which. LastQty (32) and LastPx (31) describe this fill. Used from FIX 4.3 on.',
  '150=I': 'The answer to an Order Status Request. Nothing happened to the order.',
  '150=H': 'An earlier trade is canceled (busted). ExecRefID (19) says which.',
  '150=G': 'An earlier trade is corrected. ExecRefID (19) says which.',
  '43=Y': 'This is the same message sent again, with its original sequence number.',
  '141=Y': 'Both sides restart their sequence numbers at 1.',
  '123=Y': 'The Sequence Reset stands in for messages that will not be resent.',
};

/* ── Messages ──────────────────────────────────────────────────────── */

function messageAnswer(msgType, words, version = VERSION) {
  const spec = getSpec(version, msgType);
  if (!spec) return null;
  const line = (f) => `- **${f.name} (${f.tag})**${FIX_VALUES[f.tag] && f.tag !== '35' ? `: ${Object.entries(FIX_VALUES[f.tag]).slice(0, 3).map(([v, l]) => `${code(v)} ${l}`).join(', ')}` : ''}`;
  const required = spec.required.map(line).join('\n');
  const groups = spec.groups.map((g) => `- **${g.name} (${g.counter})**, a list of: ${g.fields.map((f) => `${f.name} (${f.tag})`).join(', ')}`).join('\n');
  const wantsFields = has(words, 'field', 'require', 'tag', 'schema', 'structure', 'layout', 'optional', 'contain');
  const parts = [`**${spec.name}** (${code(`35=${msgType}`)}). ${MESSAGE_NOTES[msgType] ?? ''}`.trim()];
  if (required) parts.push(`Required in ${version.replace('FIX.', 'FIX ')}, besides the standard header:\n${required}`);
  else parts.push('It has no required fields besides the standard header.');
  if (groups) parts.push(`Lists:\n${groups}`);
  if (msgType === 'D') parts.push('Also needed for some orders: **Price (44)** for limit orders, **StopPx (99)** for stop orders.');
  if (wantsFields && spec.optional.length) parts.push(`Often useful: ${spec.optional.filter((f) => DESCRIPTIONS.has(f.tag)).slice(0, 10).map((f) => `${f.name} (${f.tag})`).join(', ')}${spec.optional.length > 10 ? `, and ${spec.optional.length - 10} more` : ''}.`);
  if (spec.missingGroups) parts.push('The dictionary leaves out the lists this message needs, so check the full specification too.');
  parts.push('You can build and check one in the **Message Generator**.');
  return { answer: parts.join('\n\n'), related: MESSAGE_RELATED[msgType] ?? [], subject: spec.name };
}
const MESSAGE_RELATED = {
  D: ['When is Price required?', 'How do I cancel an order?', 'Why was my order rejected?'],
  8: ['ExecType vs OrdStatus', 'What is a partial fill?', 'What is LeavesQty?'],
  F: ['How do I cancel an order?', 'Why was my cancel rejected?'],
  G: ['How do I change an order?', 'What is OrigClOrdID?'],
  A: ['What comes after logon?', 'How do I reset sequence numbers at logon?'],
  3: ['Session reject vs business reject', 'List all values of tag 373'],
};

/* ── Exchanges ─────────────────────────────────────────────────────── */

const PLACES = {
  india: ['nse'], indian: ['nse'], mumbai: ['nse'], japan: ['tse'], japanese: ['tse'], tokyo: ['tse'], uk: ['lse'], britain: ['lse'], london: ['lse'], germany: ['xetra'], german: ['xetra'], frankfurt: ['xetra'], france: ['euronext'], paris: ['euronext'],
  switzerland: ['six'], swiss: ['six'], zurich: ['six'], china: ['sse'], chinese: ['sse'], shanghai: ['sse'], canada: ['tsx'], toronto: ['tsx'], mexico: ['bmv'], brazil: ['b3'], singapore: ['sgx'], australia: ['asx'], sydney: ['asx'], korea: ['krx'], seoul: ['krx'],
  saudi: ['tadawul'], riyadh: ['tadawul'], dubai: ['dfm'], uae: ['dfm'], johannesburg: ['jse'], hongkong: ['hkex'], us: ['nyse', 'nasdaq'], usa: ['nyse', 'nasdaq'], america: ['nyse', 'nasdaq'], york: ['nyse', 'nasdaq'],
};
const MARKET_WORDS = ['hour', 'open', 'close', 'time', 'timezone', 'trading', 'market', 'exchange', 'mic', 'settlement', 'settle', 'currency', 'index', 'holiday', 'latency', 'auction', 'session', 'gateway'];

function marketAnswer({ raw, stems }, now) {
  if (!has(stems, ...MARKET_WORDS)) return null;
  const named = new Set();
  raw.forEach((word, i) => {
    const w = word.toLowerCase();
    const market = MARKETS.find((m) => m.name.toLowerCase() === w && (m.id !== 'six' || word === 'SIX'));
    if (market) named.add(market.id);
    // "us" is also a pronoun, so it only counts as typed "US".
    (w === 'us' && word !== 'US' ? [] : PLACES[w] ?? (w === 'hong' && raw[i + 1]?.toLowerCase() === 'kong' ? ['hkex'] : [])).forEach((id) => named.add(id));
  });
  const found = MARKETS.filter((m) => named.has(m.id));
  if (!found.length) {
    if (!(has(stems, 'market', 'exchange') && has(stems, 'open', 'close') && has(stems, 'now', 'which', 'today', 'current', 'currently'))) return null;
    const open = MARKETS.filter((m) => getMarketStatus(m, now).status === 'regular');
    return {
      answer: open.length
        ? `Open right now:\n\n${open.map((m) => `- **${m.name}** closes in ${formatCountdown(getMarketStatus(m, now).nextEventMin)}`).join('\n')}\n\n**Global Market Hours** shows them all on one timeline.`
        : 'None of the exchanges I follow is open right now. **Global Market Hours** shows when each one opens next.',
      related: ['When does NYSE open?', 'Trading hours in Japan'], subject: 'market hours',
    };
  }
  const text = found.map((m) => {
    const facts = EXCHANGE_KNOWLEDGEBASE[m.id] ?? {};
    const status = getMarketStatus(m, now);
    const span = (s) => `${formatHourDecimal(s.start)} to ${formatHourDecimal(s.end)}`;
    const lines = [`- **Regular session**: ${span(status.sessions.regular)}, ${m.tradingDays}`];
    if (status.shortDay) lines.push(`- **Shorter hours today**: ${status.shortDay.name}`);
    if (status.sessions.preMarket) lines.push(`- **Before the open**: ${span(status.sessions.preMarket)}`);
    if (status.sessions.postMarket) lines.push(`- **After the close**: ${span(status.sessions.postMarket)}`);
    if (facts.settlement) lines.push(`- **Settlement**: ${facts.settlement}`);
    if (facts.mic) lines.push(`- **MIC**: ${code(facts.mic)}, currency ${facts.currency}`);
    if (facts.fixVersion) lines.push(`- **FIX**: ${facts.fixVersion}`);
    const next = Number.isFinite(status.nextEventMin) ? ` ${status.nextEventLabel} ${formatCountdown(status.nextEventMin)}.` : '';
    return `**${m.fullName} (${m.name})**: ${status.label.toLowerCase()} now.${next}\n\n${lines.join('\n')}\n\nTimes are local (${m.timezone.split('/').pop().replace('_', ' ')}).`;
  }).join('\n\n');
  return { answer: `${text} Check the exchange's own calendar for holidays and early closes.`, related: ['Which markets are open now?', 'What is SettlType?'], subject: found[0].name };
}

/* ── Finding what a question is about ──────────────────────────────── */

const TOPIC_ENTRIES = TOPICS.flatMap((topic) => topic.ask.map((ask) => ({ topic, words: [...new Set(readQuestion(ask).stems)] })));
const weight = (word) => (COMMON.has(word) || FILLER.has(word) ? 0.4 : 1);
const total = (words) => words.reduce((sum, w) => sum + weight(w), 0);

function findTopic({ stems, content }) {
  const joined = new Set(stems);
  stems.forEach((s, i) => { if (stems[i + 1]) joined.add(s + stems[i + 1]); });
  let best = null;
  for (const { topic, words } of TOPIC_ENTRIES) {
    if (!words.every((w) => joined.has(w))) continue;
    const score = total(words);
    // The part of the question the entry explains. Everything else in it is unexplained.
    const cover = score / Math.max(total([...new Set(content)]), score);
    if (cover < 0.4 || (score < 1 && cover < 0.95)) continue;
    const rank = score + cover;
    if (!best || rank > best.rank) best = { topic, rank, score, cover };
  }
  return best;
}

/** The longest run of words that spells a field name: { tag, from, to } */
function findField({ raw, stems }) {
  let best = null;
  for (let i = 0; i < raw.length; i++) {
    let name = '';
    for (let j = i; j < Math.min(raw.length, i + 5); j++) {
      name += raw[j].toLowerCase();
      const tag = FIELDS.get(name) ?? (j === i ? FIELDS.get(stems[i]) : undefined);
      if (tag && name.length > 2 && (!best || name.length > best.length)) best = { tag, from: i, to: j, length: name.length };
    }
  }
  if (best) return best;
  const at = stems.findIndex((s, i) => (s === 'tag' || s === 'field') && nameOf(raw[i + 1]));
  if (at !== -1) return { tag: raw[at + 1], from: at, to: at + 1, length: 9 };
  return raw.length === 1 && nameOf(raw[0]) ? { tag: raw[0], from: 0, to: 0, length: 9 } : null;
}

/** "side 2", "exec type F", "ordstatus = 8" */
function findFieldValue(q, field) {
  if (!field) return null;
  let i = field.to + 1;
  while (['is', 'of', 'value', 'equal', 'code'].includes(q.stems[i])) i++;
  const value = q.raw[i];
  return value && /^(\d{1,3}|[A-Z]{1,2})$/.test(value) && (FIX_VALUES[field.tag]?.[value] || /^\d+$/.test(value)) ? value : null;
}

function findNamedValue({ stems, raw, content }) {
  const short = raw.map((w) => SHORT_NAMES[w.toLowerCase()]).find((v, i) => v && (raw[i].toLowerCase() !== 'day' || has(stems, 'order')));
  if (short) return { tag: short[0], value: short[1], score: 2, cover: 1 };
  let best = null;
  for (const v of NAMED_VALUES) {
    if (!v.stems.length || !v.stems.every((s) => stems.includes(s))) continue;
    const score = total(v.stems);
    const cover = score / Math.max(total([...new Set(content.filter((c) => c !== 'order'))]), score);
    if (cover < 0.5) continue;
    if (!best || score + cover > best.score + best.cover + 1e-9) best = { ...v, score, cover };
  }
  return best;
}

function findMessage({ raw, stems, content }) {
  const joined = MESSAGES.find((m) => m.stems.length > 1 && raw.some((w) => squash(w) === squash(m.name)));
  if (joined) return { ...joined, score: 5, cover: 1 };
  let best = null;
  for (const m of MESSAGES) {
    const at = stems.findIndex((_, i) => m.stems.every((s, k) => stems[i + k] === s));
    if (at === -1) continue;
    const score = m.stems.length + total(m.stems);
    if (!best || score > best.score) best = { ...m, score, cover: total(m.stems) / Math.max(total([...new Set(content)]), 0.4) };
  }
  return best;
}

const PAIR = /(?:^|[^\w.])([A-Za-z]\w*|\d{1,5})\s*=\s*([^\s|=,;?)]+)/g;

function pairsIn(text) {
  return [...text.matchAll(PAIR)]
    .map(([, key, value]) => ({ tag: nameOf(key) ? key : FIELDS.get(squash(key)), value: value.replace(/[.!'"`]+$/, '') }))
    .filter((p) => p.tag);
}

/** Two things side by side, for "X vs Y". */
function compareAnswer(text) {
  const m = text.match(/(?:between\s+)?(.+?)\s+(?:vs\.?|versus|and|or)\s+(.+)/i);
  if (!m || !/\b(vs|versus|differ\w*|compare\w*|between)\b/i.test(text)) return null;
  const lead = (part) => {
    const q = readQuestion(part);
    const named = findNamedValue(q);
    const field = findField(q);
    const message = findMessage(q);
    if (pairsIn(part)[0]) return first(valueAnswer(...Object.values(pairsIn(part)[0])).answer);
    if (message && message.score > 2.5) return `**${message.name}** (${code(`35=${message.msgType}`)}): ${MESSAGE_NOTES[message.msgType] ?? 'a FIX message.'}`;
    if (field && (!named || field.length > 5)) return `${fieldTitle(field.tag)}: ${lowerFirst(DESCRIPTIONS.get(field.tag)?.description ?? 'a standard field.')}`;
    if (named) return first(valueAnswer(named.tag, named.value).answer);
    return null;
  };
  const first = (answer) => answer.replace(/\n\n/, ' ').split('\n\n')[0];
  const both = [lead(m[1]), lead(m[2])];
  if (!both[0] || !both[1] || both[0] === both[1]) return null;
  return { answer: both.map((b) => `- ${b}`).join('\n'), related: [], subject: m[1] };
}

function nearestFields({ content }) {
  const words = content.filter((w) => !COMMON.has(w) && w.length > 3);
  if (!words.length) return [];
  return Object.entries(FIX_TAGS)
    .map(([tag, name]) => ({ tag, name, hit: splitName(name).split(' ').map(stem).filter((p) => words.includes(p)).length, size: name.length }))
    .filter((f) => f.hit).sort((a, b) => b.hit - a.hit || a.size - b.size).slice(0, 4);
}

function resolve(text, now) {
  const q = readQuestion(text);
  const pairs = pairsIn(text);
  if (pairs.length === 1) {
    const [{ tag, value }] = pairs;
    return tag === '35' && FIX_VALUES[35][value] ? messageAnswer(value, q.stems) : valueAnswer(tag, value);
  }
  if (pairs.length > 1) {
    return { answer: pairs.slice(0, 12).map(({ tag, value }) => `- ${code(`${tag}=${value}`)}: ${nameOf(tag)}${FIX_VALUES[tag]?.[value] ? `, **${FIX_VALUES[tag][value]}**` : ''}`).join('\n'), related: [`What is ${nameOf(pairs[0].tag)}?`], subject: nameOf(pairs[0].tag) };
  }

  const tags = q.raw.filter((w) => /^\d{1,5}$/.test(w) && nameOf(w));
  if (tags.length > 1 && has(q.stems, 'tag')) {
    const topic = findTopic(q);
    if (topic) return fromTopic(topic.topic);
    return { answer: [...new Set(tags)].slice(0, 12).map((tag) => `- ${fieldTitle(tag)}: ${lowerFirst(DESCRIPTIONS.get(tag)?.description ?? 'a standard field.')}`).join('\n'), related: [], subject: nameOf(tags[0]) };
  }

  const market = marketAnswer(q, now);
  if (market) return market;

  const unknown = q.raw.find((w, i) => /^\d{1,5}$/.test(w) && !nameOf(w) && q.stems[i - 1] === 'tag');
  if (unknown) {
    return {
      answer: `Tag ${unknown} is not in the standard FIX dictionaries.${unknown >= 5000 ? ' Numbers from 5000 up are where firms put their own tags, so its meaning is in your counterparty\'s FIX specification.' : ''}\n\nIf you have their QuickFIX XML file, load it in **Custom Dialect** and I will use it.`,
      related: ['How do custom tags work?'], subject: '',
    };
  }

  const topic = findTopic(q);
  const field = findField(q);
  const value = findFieldValue(q, field);
  if (value && !(topic && topic.score >= 2)) return valueAnswer(field.tag, value);

  const asksFields = has(q.stems, 'field', 'require', 'tag', 'schema', 'structure', 'layout');
  const asksValues = has(q.stems, 'value', 'enum', 'list');
  const message = findMessage(q);
  const named = findNamedValue(q);
  // "OrdStatus pending new" names the field and the value.
  const ofField = field && Object.entries(FIX_VALUES[field.tag] ?? {})
    .map(([value, label]) => ({ value, words: readQuestion(label).stems }))
    .filter(({ words }) => words.length && words.length >= q.content.length - 1 - (field.to - field.from) && words.every((w) => q.stems.slice(field.to + 1).includes(w)))
    .sort((x, y) => y.words.length - x.words.length)[0];
  if (ofField && !topic) return valueAnswer(field.tag, ofField.value);
  // "Required tag missing" is a reject reason, not a question about the Reject message.
  if (named && named.score > 2 && named.stems?.length > 2) return valueAnswer(named.tag, named.value);
  if (message && asksFields && !(field && field.length > squash(message.name).length)) return messageAnswer(message.msgType, q.stems, versionIn(text));
  // A field named exactly, with a question about its values or whether it is required.
  if (field && (asksValues || (has(q.stems, 'require', 'optional') && !topic))) return fieldAnswer(field.tag, q.stems);

  // An exact field name such as "ClOrdID" is a stronger signal than a topic that shares one word with it.
  const exactField = field && field.length > 5 && !FILLER.has(q.stems[field.from]) && field.to === field.from;
  if (topic && !(exactField && topic.topic.subject !== nameOf(field.tag) && topic.score <= 1 && topic.cover < 0.95)) {
    if (!(named && named.score > topic.score)) return fromTopic(topic.topic);
  }
  const compared = compareAnswer(text);
  if (compared) return compared;
  if (exactField) return fieldAnswer(field.tag, q.stems);
  if (message && message.score > 2.5 && message.cover >= 0.5 && !(named && named.score > total(message.stems))) return messageAnswer(message.msgType, q.stems);
  if (named) return valueAnswer(named.tag, named.value);
  if (field) {
    const cover = total(q.stems.slice(field.from, field.to + 1)) / Math.max(total([...new Set(q.content)]), 0.4);
    if (cover >= 0.4 || has(q.stems, 'tag')) return fieldAnswer(field.tag, q.stems);
  }
  return null;
}
const versionIn = (text) => {
  const m = text.match(/fix\s*\.?\s*(4)\.?([0-4])\b/i);
  return m ? `FIX.${m[1]}.${m[2]}` : VERSION;
};
const fromTopic = (topic) => ({ answer: topic.text, related: topic.related, subject: topic.subject });

const FOLLOW_UP = /^(and|what about|how about|why|when|also|then)\b|\b(it|its|that|this|them|those|these|they)\b/i;

export function answerQuestion(text, { previous = '', now = new Date() } = {}) {
  const found = resolve(text, now);
  if (found) return { ...found, known: true };

  if (previous && FOLLOW_UP.test(text.trim()) && text.length < 90) {
    const before = resolve(previous, now);
    const words = text.replace(/\b(it|its|that|this|them|those|these|they)\b/gi, ' ');
    const again = before?.subject && resolve(`${before.subject} ${words}`, now);
    if (again) return { ...again, known: true };
  }

  const near = nearestFields(readQuestion(text));
  const examples = ['How do I cancel an order?', 'ExecType vs OrdStatus', 'What does 103=3 mean?'];
  if (near.length) {
    return {
      answer: `I don't have a clear answer to that. These fields look closest:\n\n${near.map((f) => `- **${f.name} (${f.tag})**: ${lowerFirst((DESCRIPTIONS.get(f.tag)?.description ?? 'a standard field.').split(/(?<=\.)\s/)[0])}`).join('\n')}\n\nI only know FIX and trading sessions. Try naming the tag, the message or the reject code.`,
      related: near.slice(0, 3).map((f) => `What is ${f.name}?`), subject: '', known: false,
    };
  }
  return { answer: "I can't answer that. I only know FIX: tags, messages, reject codes, session problems and exchange hours. You can also paste a FIX message and I'll read it.", related: examples, subject: '', known: false };
}
