// Learns how a counterparty behaves from past logs: which orders it rejects, stated as rules that no accepted
// order contradicts. Nothing here is a guess about why: a rule is only what the log supports, with its evidence.

import { parseFixFile } from './fixFileDiff';
import { tagNameIn, valueMeaningIn } from './fixVersions';
import { buildFixMessage } from './fixWire';

const REQUESTS = new Set(['D', 'G', 'F']);
// Different on every message, or bookkeeping of the session: never a reason for a rejection.
const SKIP = new Set(['8', '9', '10', '34', '35', '49', '56', '50', '57', '115', '128', '11', '41', '37', '43', '52', '60', '97', '122', '58', '369', '526', '198']);
const TIME = 'time'; // the time of day in tag 52, as minutes
// Largest first: of two steps that fit the log equally well, the larger one says more.
const STEPS = [1000, 100, 50, 25, 10, 5, 1];
const TICKS = [1, 0.5, 0.1, 0.05, 0.01];
const MIN_EVIDENCE = 3;
const CHANCE = 0.01; // the most likely a rule may be to appear by luck, over every rule considered

export const REQUEST_NAMES = { D: 'New orders', G: 'Changes', F: 'Cancels' };

const isNumber = (v) => /^-?\d+(\.\d+)?$/.test(v);
const minutesOf = (stamp) => {
  const m = /^\d{8}-(\d{2}):(\d{2})/.exec(stamp || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const valueOf = (tags, tag) => (tag === TIME ? minutesOf(tags['52']) : tags[tag]);
const offStep = (value, step) => {
  const n = value / step;
  return Math.abs(n - Math.round(n)) > 1e-6;
};

const CHECKS = {
  is: (v, want) => v === want,
  missing: (v) => v === undefined,
  present: (v) => v !== undefined,
  atLeast: (v, limit) => v != null && isNumber(String(v)) && Number(v) >= limit,
  atMost: (v, limit) => v != null && isNumber(String(v)) && Number(v) <= limit,
  step: (v, step) => v !== undefined && isNumber(v) && offStep(Number(v), step),
};

/** Whether a rule covers an order: every one of its conditions holds. */
export const matches = (rule, tags) => rule.conditions.every(({ tag, op, value }) => CHECKS[op](valueOf(tags, tag), value));

/** Pairs every order, change and cancel with the counterparty's first answer to it. */
export function readRequests(text) {
  const { messages } = parseFixFile(text);
  const requests = [];
  const byId = new Map(); // sender + ClOrdID
  const bySeq = new Map(); // sender + MsgSeqNum: the latest, as numbers restart every session
  for (const message of messages) {
    const { tags } = message;
    const type = tags['35'];
    if (REQUESTS.has(type)) {
      const request = { message, tags, type, counterparty: tags['56'] || 'Unknown', outcome: null };
      // A resent copy is the same order, not a new one.
      if (tags['43'] === 'Y' && byId.has(`${tags['49']} ${tags['11']}`)) continue;
      requests.push(request);
      if (tags['11']) byId.set(`${tags['49']} ${tags['11']}`, request);
      bySeq.set(`${tags['49']} ${tags['34']}`, request);
      continue;
    }
    let request;
    let rejected = true;
    if (type === '8' || type === '9') {
      request = byId.get(`${tags['56']} ${tags['11']}`);
      rejected = type === '9' || tags['150'] === '8' || tags['39'] === '8';
    } else if (type === '3' || type === 'j') request = bySeq.get(`${tags['56']} ${tags['45']}`);
    if (!request || request.outcome) continue;
    request.outcome = rejected ? 'rejected' : 'accepted';
    request.answer = message;
    if (rejected) request.reason = reasonOf(message);
  }
  return requests;
}

function reasonOf({ tags, version }) {
  if (tags['58']) return tags['58'];
  for (const tag of ['103', '102', '373', '380']) {
    if (tags[tag]) return valueMeaningIn(tag, tags[tag], version) || `${tagNameIn(tag, version)} ${tags[tag]}`;
  }
  return 'No reason given';
}

/** Every simple condition that holds for enough of the rejected orders to be worth checking. */
function conditionsFor(rejected, accepted) {
  const out = [];
  const tags = new Set([...rejected, ...accepted].flatMap((r) => Object.keys(r.tags)).filter((t) => !SKIP.has(t)));
  for (const tag of [...tags, TIME]) {
    const bad = rejected.map((r) => valueOf(r.tags, tag)).filter((v) => v != null);
    const good = accepted.map((r) => valueOf(r.tags, tag)).filter((v) => v != null);
    const numbers = good.length > 0 && [...good, ...bad].every((v) => isNumber(String(v)));
    const kinds = new Set(good);
    if (tag !== TIME) {
      if (bad.length < rejected.length) out.push({ tag, op: 'missing' });
      out.push({ tag, op: 'present' });
      const counts = new Map();
      bad.forEach((v) => counts.set(v, (counts.get(v) || 0) + 1));
      for (const [value, count] of counts) if (count >= MIN_EVIDENCE) out.push({ tag, op: 'is', value });
    }
    if (!numbers || kinds.size < 8) continue;
    let low = Infinity;
    let high = -Infinity;
    for (const v of good) {
      low = Math.min(low, Number(v));
      high = Math.max(high, Number(v));
    }
    // The limit is somewhere between the last accepted value and the first rejected one: claim only the latter.
    const over = bad.map(Number).filter((v) => v > high);
    const under = bad.map(Number).filter((v) => v < low);
    if (over.length) out.push({ tag, op: 'atLeast', value: Math.min(...over), accepted: high });
    if (under.length) out.push({ tag, op: 'atMost', value: Math.max(...under), accepted: low });
    if (tag === TIME) continue;
    const steps = good.every((v) => Number.isInteger(Number(v))) ? STEPS : TICKS;
    steps.forEach((step) => out.push({ tag, op: 'step', value: step }));
  }
  return out;
}

/** The largest set of rules, simplest first, that accepted orders never contradict. */
function learnRules(answered) {
  const rejected = answered.filter((r) => r.outcome === 'rejected');
  const accepted = answered.filter((r) => r.outcome === 'accepted');
  const rules = [];
  if (!rejected.length || !accepted.length) return { rules, unexplained: rejected };
  const luck = rejected.length / answered.length;
  const single = conditionsFor(rejected, accepted).map((c) => [c]);
  const plain = single.filter(([c]) => ['is', 'missing', 'present'].includes(c.op));
  const pairs = plain.flatMap(([a], i) => plain.slice(i + 1).filter(([b]) => a.tag !== b.tag).map(([b]) => [a, b]));
  let left = rejected;
  for (const pool of [single, pairs]) {
    const refuted = new Set();
    for (;;) {
      // Best covered first; the accepted orders are only searched until one contradicts the rule.
      const ranked = pool
        .filter((c) => !refuted.has(c))
        .map((conditions) => ({ conditions, covers: left.filter((r) => matches({ conditions }, r.tags)).length }))
        .filter(({ covers }) => covers >= MIN_EVIDENCE && luck ** covers * pool.length < CHANCE)
        .sort((a, b) => b.covers - a.covers);
      const found = ranked.find((rule) => {
        const wrong = accepted.some((r) => matches(rule, r.tags));
        if (wrong) refuted.add(rule.conditions);
        return !wrong;
      });
      if (!found) break;
      const rule = { conditions: found.conditions };
      const evidence = rejected.filter((r) => matches(rule, r.tags));
      rules.push({ ...rule, id: found.conditions.map((c) => `${c.tag}${c.op}${c.value ?? ''}`).join('+'), evidence, reasons: countReasons(evidence) });
      left = left.filter((r) => !matches(rule, r.tags));
    }
  }
  return { rules: rules.sort((a, b) => b.evidence.length - a.evidence.length), unexplained: left };
}

function countReasons(requests) {
  const counts = new Map();
  requests.forEach((r) => counts.set(r.reason, (counts.get(r.reason) || 0) + 1));
  return [...counts].map(([text, count]) => ({ text, count })).sort((a, b) => b.count - a.count);
}

/** Learns from the first part of the log and scores the rules on the rest, which they have not seen. */
function trial(answered) {
  const cut = Math.floor(answered.length * 0.7);
  const later = answered.slice(cut);
  const rejects = later.filter((r) => r.outcome === 'rejected').length;
  if (cut < 20 || rejects < MIN_EVIDENCE) return null;
  const { rules } = learnRules(answered.slice(0, cut));
  const foreseen = later.filter((r) => rules.some((rule) => matches(rule, r.tags)));
  const caught = foreseen.filter((r) => r.outcome === 'rejected').length;
  return { orders: later.length, rejects, caught, falseAlarms: foreseen.length - caught };
}

/**
 * Rules that began or ended during the log. A rule that holds in a later stretch but that earlier orders contradict
 * is new; one that holds in an early stretch but is contradicted afterwards is gone. `answered` leaves out the
 * rejections that a steady rule explains, as those say nothing about a change.
 */
function findChanges(answered) {
  const began = new Map();
  const ended = new Map();
  const size = answered.length;
  if (size < 40) return [];
  const at = new Map(answered.map((r, i) => [r, i]));
  const consider = (part, late) => {
    for (const rule of learnRules(part).rules) {
      const covered = answered.filter((r) => matches(rule, r.tags));
      const accepted = covered.filter((r) => r.outcome === 'accepted');
      if (accepted.length < MIN_EVIDENCE) continue;
      const turn = late ? at.get(accepted.at(-1)) : at.get(accepted[0]);
      const rejected = covered.filter((r) => r.outcome === 'rejected');
      const inForce = rejected.filter((r) => (late ? at.get(r) > turn : at.get(r) < turn));
      // The other side of the turn has to be nearly all accepted, or this is only a rule that does not hold.
      const strays = rejected.length - inForce.length;
      if (inForce.length < MIN_EVIDENCE || strays > accepted.length * 0.1) continue;
      const known = late ? began : ended;
      const kind = rule.conditions.map((c) => `${c.tag}${c.op}${c.op === 'is' ? c.value : ''}`).join('+');
      if ((known.get(kind)?.evidence.length ?? 0) >= inForce.length) continue;
      known.set(kind, { ...rule, kind: late ? 'began' : 'ended', evidence: inForce, reasons: countReasons(inForce), accepted, turn: late ? inForce[0] : accepted[0] });
    }
  };
  for (const part of [0.25, 0.5, 0.75, 0.9]) consider(answered.slice(Math.floor(size * part)), true);
  for (const part of [0.1, 0.25, 0.5, 0.75]) consider(answered.slice(0, Math.floor(size * part)), false);
  // One change often fits several descriptions: keep the one with the most evidence.
  const found = [];
  for (const change of [...began.values(), ...ended.values()].sort((a, b) => b.evidence.length - a.evidence.length || a.conditions.length - b.conditions.length)) {
    const taken = new Set(found.filter((f) => f.kind === change.kind).flatMap((f) => f.evidence));
    if (change.evidence.filter((r) => !taken.has(r)).length >= MIN_EVIDENCE) found.push(change);
  }
  return found;
}

/** One profile per counterparty and kind of request, busiest first. */
export function learnTwins(text) {
  const groups = new Map();
  for (const request of readRequests(text)) {
    const key = `${request.counterparty} ${request.type}`;
    if (!groups.has(key)) groups.set(key, { key, counterparty: request.counterparty, type: request.type, requests: [] });
    groups.get(key).requests.push(request);
  }
  return [...groups.values()]
    .map(({ requests, ...group }) => {
      const answered = requests.filter((r) => r.outcome);
      const learned = learnRules(answered);
      const changes = findChanges(answered.filter((r) => !learned.rules.some((rule) => matches(rule, r.tags))));
      // A rule that began is in force now, although older orders were accepted.
      const begun = changes.filter((c) => c.kind === 'began');
      const rules = [...learned.rules, ...begun].sort((a, b) => b.evidence.length - a.evidence.length);
      const covered = new Set(begun.flatMap((c) => c.evidence));
      const unexplained = learned.unexplained.filter((r) => !covered.has(r));
      const accepted = answered.filter((r) => r.outcome === 'accepted');
      const seen = {};
      const ranges = {};
      for (const { tags } of accepted) for (const [tag, value] of Object.entries(tags)) if (!SKIP.has(tag)) (seen[tag] ??= new Set()).add(value);
      for (const [tag, values] of Object.entries(seen)) {
        const numbers = [...values].map((v) => (isNumber(v) ? Number(v) : NaN));
        if (values.size >= 8 && !numbers.some(Number.isNaN)) ranges[tag] = [numbers.reduce((a, b) => Math.min(a, b)), numbers.reduce((a, b) => Math.max(a, b))];
      }
      return {
        ...group,
        version: requests[0].message.version,
        total: requests.length,
        accepted: accepted.length,
        rejected: answered.length - accepted.length,
        unanswered: requests.length - answered.length,
        rules,
        unexplained,
        unexplainedReasons: countReasons(unexplained),
        changes,
        // A recent accepted order that no current rule covers: the model for practice orders and answers.
        example: accepted.findLast((r) => !rules.some((rule) => matches(rule, r.tags))) ?? null,
        trial: trial(answered),
        seen,
        ranges,
      };
    })
    .sort((a, b) => b.total - a.total);
}

/** What the log says about an order that has not been sent. `news`: what the counterparty was never seen to accept. */
export function predict(twin, text) {
  const message = parseFixFile(text).messages[0];
  if (!message) return { error: 'This is not a FIX message. It should start with 8=FIX.' };
  if (message.tags['35'] !== twin.type) return { error: `These rules are about ${REQUEST_NAMES[twin.type].toLowerCase()} (35=${twin.type}). This message is 35=${message.tags['35'] || '?'}.` };
  const broken = twin.rules.filter((rule) => matches(rule, message.tags));
  const news = Object.entries(message.tags)
    .filter(([tag]) => !SKIP.has(tag))
    .map(([tag, value]) => {
      const range = twin.ranges[tag];
      if (!twin.seen[tag]) return { tag, value, why: 'field' };
      if (range) return isNumber(value) && Number(value) >= range[0] && Number(value) <= range[1] ? null : { tag, value, why: 'range', range };
      return twin.seen[tag].size <= 50 && !twin.seen[tag].has(value) ? { tag, value, why: 'value' } : null;
    })
    .filter(Boolean);
  return { verdict: broken.length ? 'rejected' : news.length || !twin.accepted ? 'unknown' : 'accepted', broken, news };
}

const clock = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

function describeCondition({ tag, op, value, accepted }, version) {
  if (tag === TIME) return op === 'atLeast' ? `sent at ${clock(value)} UTC or later (latest accepted: ${clock(accepted)})` : `sent at ${clock(value)} UTC or earlier (earliest accepted: ${clock(accepted)})`;
  const name = `${tagNameIn(tag, version) || 'Tag'} (${tag})`;
  const say = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 8 });
  const meaning = op === 'is' && valueMeaningIn(tag, value, version);
  return {
    is: () => `${name} is ${value}${meaning && meaning !== value ? `, ${meaning.toLowerCase().replace(/_/g, ' ')}` : ''}`,
    missing: () => `${name} is missing`,
    present: () => `${name} is sent`,
    atLeast: () => `${name} is ${say(value)} or more (largest accepted: ${say(accepted)})`,
    atMost: () => `${name} is ${say(value)} or less (smallest accepted: ${say(accepted)})`,
    step: () => `${name} is not a multiple of ${say(value)}`,
  }[op]();
}

export const describeRule = (rule, version) => rule.conditions.map((c) => describeCondition(c, version)).join(' and ');

/** The rulebook as text, to share or keep with the counterparty's specification. */
export function rulebookText(twin) {
  const lines = [`${twin.counterparty}: ${REQUEST_NAMES[twin.type].toLowerCase()}`, `Learned from ${twin.accepted} accepted and ${twin.rejected} rejected.`, ''];
  twin.rules.forEach((rule, i) => lines.push(`${i + 1}. Rejects when ${describeRule(rule, twin.version)}. Seen ${rule.evidence.length} times, never accepted.`, `   Answer: ${rule.reasons[0].text}`));
  if (!twin.rules.length) lines.push('No rule found.');
  if (twin.unexplained.length) lines.push('', `Not explained by the log: ${twin.unexplained.length}`, ...twin.unexplainedReasons.map((r) => `- ${r.text} (${r.count})`));
  return lines.join('\n');
}

/** A made-up broker log: four rules to find, a few credit rejections that nothing in the orders explains and, from order `changeAt`, a ban on one symbol. */
export function sampleTwinLog(count = 600, { changeAt = Infinity } = {}) {
  let seed = 41;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (list) => list[Math.floor(random() * list.length)];
  const lines = [];
  const seq = { TRADER: 1, 'BROKER-X': 1 };
  let now = Date.UTC(2026, 11, 1, 9, 0, 0);
  const stamp = () => new Date(now).toISOString().replace(/-/g, '').replace('T', '-').replace('Z', '');
  const send = (from, to, type, fields) => {
    const all = [['35', type], ['49', from], ['56', to], ['34', seq[from]++], ['52', stamp()], ...fields];
    lines.push(buildFixMessage(all.map(([tag, val]) => ({ tag, val: String(val) }))).message.replace(/\x01/g, '|'));
  };
  for (let i = 1; i <= count; i++) {
    now += 20_000 + Math.floor(random() * 40_000);
    const qty = random() < 0.05 ? 1 + Math.floor(random() * 3000) : 100 * (1 + Math.floor(random() * (random() < 0.06 ? 400 : 120)));
    const side = pick(['1', '1', '2', '2', '5']);
    const type = pick(['1', '2', '2']);
    const tif = random() < 0.05 ? '4' : pick(['0', '0', '3']);
    const locate = side === '5' ? random() < 0.8 : false;
    const order = [['11', `ORD${i}`], ['55', pick(['AAPL', 'MSFT', 'IBM', 'VOD', 'NVDA'])], ['54', side], ['38', qty], ['40', type], ...(type === '2' ? [['44', (50 + random() * 150).toFixed(2)]] : []), ['59', tif], ...(locate ? [['114', 'N']] : []), ['60', stamp()]];
    send('TRADER', 'BROKER-X', 'D', order);
    now += 5 + Math.floor(random() * 30);
    const refusal =
      (qty % 100 && ['13', 'Odd lots not supported']) || (qty > 15000 && ['3', 'Exceeds maximum order size']) || (tif === '4' && ['11', 'TIF not supported']) ||
      (side === '5' && !locate && ['99', 'Locate required']) || (random() < 0.01 && ['3', 'Credit limit reached']) || (i >= changeAt && order[1][1] === 'VOD' && ['1', 'Symbol no longer supported']);
    const head = [['37', `X${i}`], ['11', `ORD${i}`], ['17', `E${i}`]];
    const tail = [['55', order[1][1]], ['54', side], ['38', qty], ['151', refusal ? 0 : qty], ['14', 0], ['6', 0]];
    send('BROKER-X', 'TRADER', '8', [...head, ['150', refusal ? '8' : '0'], ['39', refusal ? '8' : '0'], ...tail, ...(refusal ? [['103', refusal[0]], ['58', refusal[1]]] : [])]);
  }
  return lines.join('\n');
}
