import { describe, expect, it } from 'vitest';
import { validateFIXMessage } from '@/lib/fixParser';
import { describeRule, learnTwins, predict, sampleTwinLog } from '@/lib/twinEngine';
import { practiceOrders, respond } from '@/lib/twinPractice';

const [steady] = learnTwins(sampleTwinLog());
const [changed] = learnTwins(sampleTwinLog(600, { changeAt: 420 }));
const field = (text, tag) => text.split('|').find((f) => f.startsWith(`${tag}=`))?.slice(String(tag).length + 1);

describe('changes in what a counterparty rejects', () => {
  it('reports none for a broker that did not change', () => {
    expect(steady.changes).toEqual([]);
  });
  it('finds the rule that began, when it began, and uses it for new orders', () => {
    expect(changed.changes).toHaveLength(1);
    const [change] = changed.changes;
    expect(change.kind).toBe('began');
    expect(describeRule(change, changed.version)).toContain('Symbol (55) is VOD');
    expect(Number(change.turn.tags['11'].slice(3))).toBeGreaterThanOrEqual(420);
    expect(changed.rules).toHaveLength(5);
    const order = practiceOrders(changed)[0].order.replace(/55=[^|]*/, '55=VOD');
    expect(predict(changed, order).verdict).toBe('rejected');
  });
  it('finds a rule that ended, and no longer applies it', () => {
    const lines = sampleTwinLog(600, { changeAt: 420 }).split('\n');
    const pairs = [];
    for (let i = 0; i < lines.length; i += 2) pairs.push(lines.slice(i, i + 2));
    const [twin] = learnTwins([...pairs.slice(419), ...pairs.slice(0, 419)].flat().join('\n'));
    expect(twin.changes.map((c) => c.kind)).toEqual(['ended']);
    expect(twin.rules).toHaveLength(4);
  });
});

describe('practising', () => {
  it('has an order that passes and one for every rule, each answered as expected', () => {
    const orders = practiceOrders(steady);
    expect(orders).toHaveLength(5);
    orders.forEach(({ rule, order }, i) => {
      expect(validateFIXMessage(order).errors).toEqual([]);
      const { reply, broken } = respond(steady, order, { step: i + 1 });
      expect(validateFIXMessage(reply).errors).toEqual([]);
      expect(field(reply, 39)).toBe(rule ? '8' : '0');
      if (rule) {
        expect(broken).toContain(rule);
        expect(field(reply, 58)).toBe(rule.evidence.at(-1).answer.tags['58']);
      }
    });
  });
  it('answers with the values of the new order, not the old one', () => {
    const order = practiceOrders(steady)[0].order.replace(/\|11=[^|]*/, '|11=MINE').replace(/\|38=[^|]*/, '|38=700').replace(/\|55=[^|]*/, '|55=IBM');
    const { reply } = respond(steady, order, { step: 9 });
    expect([11, 38, 151, 55, 34, 49, 56].map((t) => field(reply, t))).toEqual(['MINE', '700', '700', 'IBM', '9', 'BROKER-X', 'TRADER']);
  });
  it('explains what it cannot answer', () => {
    expect(respond(steady, 'hello').error).toMatch(/not a FIX message/);
  });
});
