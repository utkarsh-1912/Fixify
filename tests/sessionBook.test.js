import { describe, expect, it } from 'vitest';
import { ordersCsv, readLog, sampleSessionLog } from '@/lib/sessionBook';

const msg = (type, seq, sec, from, rest) => `8=FIX.4.4|9=0|35=${type}|34=${seq}|49=${from}|56=${from === 'C' ? 'B' : 'C'}|52=20260615-09:30:${String(sec).padStart(2, '0')}.000|${rest}|10=000|`;
const read = (...lines) => readLog(lines.join('\n'));
const NEW = msg('D', 1, 0, 'C', '11=1|55=X|54=1|38=100');
const fill = (seq, exec, qty, px, cum, status, rest = '') => msg('8', seq, seq, 'B', `11=1|37=9|17=${exec}|150=F|39=${status}|32=${qty}|31=${px}|14=${cum}${rest}`);
const kinds = (o) => o.issues.map((i) => i.kind);

describe('orders', () => {
  it('gives each order its last state', () => {
    const { orders } = read(NEW, fill(1, 'a', 40, 10, 40, '1'), fill(2, 'b', 60, 11, 100, '2'));
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({ id: '1', brokerId: '9', client: 'C', broker: 'B', status: expect.stringMatching(/filled/i), state: 'closed', filled: 100, leaves: 0, fills: 2, issues: [] });
    expect(orders[0].avgPx).toBeCloseTo(10.6);
  });
  it('follows a replaced order as one order', () => {
    const { orders } = read(NEW, msg('G', 2, 1, 'C', '11=2|41=1|38=200'), msg('8', 1, 2, 'B', '11=2|41=1|37=9|17=r|150=5|39=0|38=200|14=0|151=200'));
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({ qty: 200, leaves: 200, state: 'open' });
    expect(kinds(orders[0])).toEqual(['unanswered']); // the first request never got its own answer
  });
  it('points out what does not add up', () => {
    expect(kinds(read(NEW, fill(1, 'a', 40, 10, 90, '1')).orders[0])).toEqual(['quantity']);
    expect(kinds(read(NEW, fill(1, 'a', 150, 10, 150, '2')).orders[0])).toEqual(['overfill']);
    expect(kinds(read(NEW, fill(1, 'a', 40, 10, 40, '1'), fill(2, 'a', 40, 10, 40, '1')).orders[0])).toEqual(['duplicate']);
    expect(kinds(read(NEW, msg('8', 1, 1, 'B', '11=1|37=9|17=c|150=4|39=4|14=0'), fill(2, 'a', 40, 10, 40, '4')).orders[0])).toEqual(['late']);
    expect(read(NEW).orders[0]).toMatchObject({ state: 'unanswered', status: 'No answer', issues: [{ kind: 'unanswered' }] });
  });
  it('takes back a busted fill, and does not add up fills when the order began before the log', () => {
    const bust = msg('8', 3, 3, 'B', '11=1|37=9|17=c|19=a|150=H|39=0|14=0');
    expect(read(NEW, fill(1, 'a', 40, 10, 40, '1'), bust).orders[0]).toMatchObject({ filled: 0, issues: [] });
    expect(read(fill(1, 'z', 10, 10, 90, '1')).orders[0]).toMatchObject({ filled: 90, issues: [] });
  });
  it('counts a message logged by both sides once, and keeps equal IDs of different clients apart', () => {
    const f = fill(1, 'a', 40, 10, 40, '1');
    expect(read(NEW, NEW, f, f)).toMatchObject({ total: 4, copies: 2, orders: [{ filled: 40, issues: [] }] });
    expect(read(NEW, NEW.replace('49=C', '49=OTHER')).orders).toHaveLength(2);
  });
  it('exports safely', () => {
    expect(ordersCsv(read(NEW.replace('55=X', '55==cmd()')).orders)).toContain('"\'=cmd()"');
  });
});

describe('sessions', () => {
  const beat = (seq, sec, from, rest = '112=x') => msg('0', seq, sec, from, rest);
  const events = (...lines) => read(...lines).sessions[0].events.map((e) => e.kind);
  it('finds gaps per direction', () => {
    const { sessions } = read(beat(1, 0, 'C'), beat(1, 0, 'B'), beat(5, 1, 'C'), beat(2, 1, 'B'));
    expect(sessions[0]).toMatchObject({ missing: 3, problems: 1 });
    expect(sessions[0].events[0].text).toBe('Messages 2 to 4 from C are missing (3)');
  });
  it('accepts resent messages, gap fills and a restart at logon', () => {
    expect(events(beat(5, 0, 'C'), beat(3, 1, 'C', '43=Y'), msg('4', 6, 2, 'C', '123=Y|36=10'), beat(10, 3, 'C'))).toEqual(['reset']);
    expect(events(beat(50, 0, 'C'), msg('A', 1, 1, 'C', '108=30|141=Y'), beat(2, 2, 'C'))).toEqual(['logon']);
  });
  it('notices numbers that go back', () => {
    expect(events(beat(5, 0, 'C'), beat(4, 1, 'C'))).toEqual(['low']);
  });
  it('notices a silent line only after a logon said how often to expect a heartbeat', () => {
    expect(events(msg('A', 1, 0, 'C', '108=10'), beat(2, 14, 'C'))).toEqual(['logon']);
    expect(events(msg('A', 1, 0, 'C', '108=10'), beat(2, 40, 'C'))).toEqual(['logon', 'silence']);
    expect(events(beat(1, 0, 'C'), beat(2, 59, 'C'))).toEqual([]);
  });
  it('matches a test request with its answer', () => {
    expect(events(msg('1', 1, 0, 'C', '112=p'), beat(1, 1, 'B', '112=p'))).toEqual([]);
    expect(events(msg('1', 1, 0, 'C', '112=p'), beat(1, 1, 'B', '112=q'))).toEqual(['test']);
  });
});

it('the sample shows one of each', () => {
  const { orders, sessions } = readLog(sampleSessionLog());
  expect(orders.map((o) => o.state)).toEqual(['closed', 'rejected', 'open', 'unanswered']);
  expect(orders[2].issues.map((i) => i.kind).sort()).toEqual(['quantity', 'reject']);
  expect(new Set(sessions[0].events.map((e) => e.kind))).toEqual(new Set(['logon', 'gap', 'resend', 'silence', 'test', 'logout']));
});

it('reads 60,000 messages in a moment, and survives text that is not FIX', () => {
  const lines = [];
  for (let i = 0; i < 30_000; i++) lines.push(msg('D', i + 1, 0, 'C', `11=${i}|38=1`), msg('8', i + 1, 1, 'B', `11=${i}|37=b${i}|17=${i}|150=F|39=2|32=1|31=1|14=1`));
  const start = Date.now();
  expect(readLog(lines.join('\n')).orders).toHaveLength(30_000);
  expect(Date.now() - start).toBeLessThan(30000);
  expect(readLog('hello\n8=FIX.4.4|\n8=FIX.4.4|35=8|')).toMatchObject({ orders: [], sessions: [] });
});
