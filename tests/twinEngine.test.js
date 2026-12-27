import { describe, expect, it } from 'vitest';
import { describeRule, learnTwins, predict, readRequests, rulebookText, sampleTwinLog } from '@/lib/twinEngine';

const line = (o) => ['8=FIX.4.4', ...Object.entries(o).map(([t, v]) => `${t}=${v}`)].join('|') + '|';
const fix = (type, from, to, seq, rest) => ['8=FIX.4.4', '9=1', `35=${type}`, `49=${from}`, `56=${to}`, `34=${seq}`, '52=20261201-10:00:00', ...rest, '10=000'].join('|') + '|';
/** Orders given as [fields, answer]: true accepted, a string rejected with that text. */
const log = (orders) => orders.flatMap(([fields, answer], i) => [
  fix('D', 'ME', 'BRK', i + 1, [`11=O${i}`, ...fields]),
  ...(answer === null ? [] : [fix('8', 'BRK', 'ME', i + 1, [`11=O${i}`, answer === true ? '150=0' : '150=8', answer === true ? '39=0' : '39=8', ...(answer === true ? [] : [`58=${answer}`])])]),
]).join('\n');
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const said = (twin) => twin.rules.map((r) => describeRule(r, twin.version));

describe('reading orders and their answers', () => {
  it('uses the first answer, and leaves unanswered orders out of the counts', () => {
    const text = [log([[['55=A'], true], [['55=A'], null]]), fix('8', 'BRK', 'ME', 9, ['11=O0', '150=8', '39=8'])].join('\n');
    const [twin] = learnTwins(text);
    expect(twin).toMatchObject({ counterparty: 'BRK', type: 'D', total: 2, accepted: 1, rejected: 0, unanswered: 1 });
  });
  it('understands session rejects, business rejects and cancel rejects', () => {
    const text = [
      fix('D', 'ME', 'BRK', 1, ['11=A']), fix('3', 'BRK', 'ME', 1, ['45=1', '373=5']),
      fix('D', 'ME', 'BRK', 2, ['11=B']), fix('j', 'BRK', 'ME', 2, ['45=2', '380=3', '58=Not today']),
      fix('F', 'ME', 'BRK', 3, ['11=C', '41=A']), fix('9', 'BRK', 'ME', 3, ['11=C', '41=A', '102=0']),
    ].join('\n');
    expect(readRequests(text).map((r) => [r.type, r.outcome])).toEqual([['D', 'rejected'], ['D', 'rejected'], ['F', 'rejected']]);
    expect(readRequests(text)[1].reason).toBe('Not today');
  });
  it('counts a resent order once, and keeps brokers apart', () => {
    const text = [log([[['55=A'], true]]), fix('D', 'ME', 'BRK', 1, ['43=Y', '11=O0', '55=A']), fix('D', 'ME', 'OTHER', 1, ['11=Z', '55=A'])].join('\n');
    expect(learnTwins(text).map((t) => [t.counterparty, t.total])).toEqual([['BRK', 1], ['OTHER', 1]]);
  });
  it('has nothing to say about text without orders', () => {
    expect(learnTwins('')).toEqual([]);
    expect(learnTwins('hello\nworld')).toEqual([]);
  });
});

describe('learning rules', () => {
  it('finds the four rules of the sample broker and leaves credit rejections unexplained', () => {
    const [twin] = learnTwins(sampleTwinLog());
    expect(said(twin)).toHaveLength(4);
    const text = said(twin).join('\n');
    expect(text).toMatch(/OrderQty \(38\) is not a multiple of 100/);
    expect(text).toMatch(/OrderQty \(38\) is 1[5-9],\d+ or more \(largest accepted: 1\d,\d00\)/);
    expect(text).toMatch(/TimeInForce \(59\) is 4, fill or kill/i);
    expect(text).toMatch(/Side \(54\) is 5.* and .*\(114\) is missing|\(114\) is missing and Side \(54\) is 5/);
    expect(twin.unexplained.length).toBeGreaterThan(0);
    expect(twin.unexplainedReasons.map((r) => r.text)).toContain('Credit limit reached');
    expect(twin.trial.caught / twin.trial.rejects).toBeGreaterThan(0.7);
    expect(twin.trial.falseAlarms).toBeLessThanOrEqual(3);
  });
  it('never states a rule that an accepted order contradicts', () => {
    const orders = [...times(30, () => [['55=AAPL', '59=0'], true]), ...times(10, () => [['55=AAPL', '59=4'], 'No FOK']), [['55=AAPL', '59=4'], true]];
    expect(learnTwins(log(orders))[0].rules).toEqual([]);
  });
  it('does not turn one or two rejections into a rule', () => {
    const orders = [...times(50, () => [['59=0'], true]), ...times(2, () => [['59=4'], 'No FOK'])];
    const [twin] = learnTwins(log(orders));
    expect(twin.rules).toEqual([]);
    expect(twin.unexplained).toHaveLength(2);
  });
  it('finds no rules in rejections that are random', () => {
    let seed = 5;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let found = 0;
    for (let run = 0; run < 20; run++) {
      const orders = times(300, () => [[`55=${'ABCDE'[Math.floor(random() * 5)]}`, `54=${1 + Math.floor(random() * 2)}`, `38=${100 * (1 + Math.floor(random() * 90))}`, `59=${Math.floor(random() * 4)}`], random() < 0.1 ? 'No' : true]);
      found += learnTwins(log(orders))[0].rules.length;
    }
    expect(found).toBeLessThanOrEqual(1);
  });
  it('learns a closing time, and says nothing when every order was rejected', () => {
    const at = (h, m) => `52=20261201-${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
    const text = times(60, (i) => {
      const late = i % 6 === 5;
      const stamp = late ? at(21, i % 60) : at(9 + (i % 10), i % 60);
      return [fix('D', 'ME', 'BRK', i + 1, [`11=O${i}`, '55=A']).replace('52=20261201-10:00:00', stamp), fix('8', 'BRK', 'ME', i + 1, [`11=O${i}`, `39=${late ? 8 : 0}`, '58=Closed'])];
    }).flat().join('\n');
    expect(said(learnTwins(text)[0])[0]).toMatch(/^sent at 21:05 UTC or later \(latest accepted: 18:\d\d\)$/);
    expect(learnTwins(log(times(5, () => [['55=A'], 'No'])))[0].rules).toEqual([]);
  });
});

describe('checking an order before sending it', () => {
  const [twin] = learnTwins(sampleTwinLog());
  const order = (o) => line({ 35: 'D', 49: 'TRADER', 56: 'BROKER-X', 11: 'NEW', 55: 'AAPL', 54: '1', 38: '500', 40: '1', 59: '0', ...o });
  it('says which rule an order breaks', () => {
    const result = predict(twin, order({ 38: '150' }));
    expect(result.verdict).toBe('rejected');
    expect(result.broken[0].reasons[0].text).toBe('Odd lots not supported');
  });
  it('accepts what was accepted before, and is unsure about what it never saw', () => {
    expect(predict(twin, order({})).verdict).toBe('accepted');
    expect(predict(twin, order({ 55: 'TSLA' }))).toMatchObject({ verdict: 'unknown', news: [{ tag: '55', value: 'TSLA', why: 'value' }] });
    expect(predict(twin, order({ 38: '14000' }))).toMatchObject({ verdict: 'unknown', news: [{ tag: '38', why: 'range' }] });
    expect(predict(twin, order({ 9001: 'X' })).news).toEqual([{ tag: '9001', value: 'X', why: 'field' }]);
  });
  it('explains input it cannot check', () => {
    expect(predict(twin, 'hello').error).toMatch(/not a FIX message/);
    expect(predict(twin, order({ 35: 'F' })).error).toMatch(/35=F/);
  });
  it('writes the rulebook as text', () => {
    expect(rulebookText(twin)).toMatch(/1\. Rejects when .*never accepted/);
    expect(rulebookText(twin)).toMatch(/Credit limit reached/);
  });
});
