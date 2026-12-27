// Practising against a learned counterparty: it answers an order the way its own past answers look.

import { toWire } from './fixFileDiff';
import { buildFixMessage, fixTimestamp } from './fixWire';
import { parseFixFile } from './fixFileDiff';
import { matches, predict } from './twinEngine';

const BODY = new Set(['8', '9', '10']);
const listOf = (message) => toWire(message).split(/[|\x01]/).filter(Boolean).map((f) => [f.slice(0, f.indexOf('=')), f.slice(f.indexOf('=') + 1)]).filter(([tag]) => !BODY.has(tag));
const build = (fields, version) => buildFixMessage(fields.map(([tag, val]) => ({ tag, val: String(val) })), { beginString: version }).message.replace(/\x01/g, '|');
const versionOf = (message) => message.tags['8'] || 'FIX.4.4';

/**
 * The counterparty's answer to an order: a past answer of the same kind, with the values that came from the old order
 * replaced by those of the new one. `step` numbers the messages of the practice session.
 */
export function respond(twin, text, { step = 1, now = new Date() } = {}) {
  const verdict = predict(twin, text);
  if (verdict.error) return verdict;
  const order = parseFixFile(text).messages[0].tags;
  const past = verdict.broken.length ? verdict.broken[0].evidence.at(-1) : twin.example;
  if (!past) return { ...verdict, reply: null };
  const own = { 34: step, 37: `SIM-${step}`, 17: `SIM-E${step}`, 52: fixTimestamp(now), 60: fixTimestamp(now), 49: order['56'], 56: order['49'], 45: order['34'], 11: order['11'], 41: order['41'] };
  const reply = [];
  for (const [tag, value] of listOf(past.answer)) {
    let next = value;
    if (tag in own) next = own[tag];
    else if (past.tags[tag] === value) next = order[tag];
    else if (['151', '14', '32'].includes(tag) && value !== '0' && value === past.tags['38']) next = order['38'];
    if (next !== undefined) reply.push([tag, next]);
  }
  return { ...verdict, reply: build(reply, versionOf(past.answer)) };
}

/** Orders to practise with: one that passes, and one for every rule that breaks it. */
export function practiceOrders(twin, now = new Date()) {
  const from = (request, i) => {
    const own = { 11: `TEST-${i}`, 34: i, 52: fixTimestamp(now), 60: fixTimestamp(now) };
    // A rule about the time of day only holds at that time, so its order keeps its own.
    const fixedTime = request.rule?.conditions.some((c) => c.tag === 'time');
    return build(listOf(request.message).map(([tag, value]) => [tag, tag in own && !(fixedTime && tag === '52') ? own[tag] : value]), versionOf(request.message));
  };
  const orders = [];
  if (twin.example) orders.push({ rule: null, order: from(twin.example, 1) });
  for (const rule of twin.rules) {
    // Prefer an order that breaks only this rule, so the answer is clearly about it.
    const clean = rule.evidence.findLast((r) => twin.rules.filter((other) => matches(other, r.tags)).length === 1) ?? rule.evidence.at(-1);
    orders.push({ rule, order: from({ ...clean, rule }, orders.length + 1) });
  }
  return orders;
}
