import { describe, it, expect } from 'vitest';
import { analyseLatency, detectDelimiter, parseTimestampMicros, sampleExtremes } from '@/lib/latencyEngine';

const order = (id, send, extra = '') => `8=FIX.4.4|35=D|34=1|49=BANKA|56=BROKER|52=20260613-12:00:${send}|11=${id}|55=AAPL|60=20260613-12:00:00.102340|${extra}10=220|`;
const report = (id, send) => `8=FIX.4.4|35=8|34=2|49=BROKER|56=BANKA|52=20260613-12:00:${send}|11=${id}|55=AAPL|10=185|`;
const LOG = [order('A1', '00.100120'), report('A1', '00.106550'), order('A2', '01.000000'), report('A2', '01.002000'), report('ZZ', '02.000000')].join('\n');

describe('latency engine', () => {
  it('measures hop latency and round trips in microseconds', () => {
    const { messages, pairs, stats } = analyseLatency(LOG);
    expect(messages.map((m) => m.hopLatency)).toEqual([2220, null, 897660, null, null]);
    expect(pairs).toEqual([
      { clOrdId: 'A1', requestSeq: '1', responseSeq: '2', reqTime: '12:00:00.100120', respTime: '12:00:00.106550', rttMicroseconds: 6430, symbol: 'AAPL' },
      { clOrdId: 'A2', requestSeq: '1', responseSeq: '2', reqTime: '12:00:01.000000', respTime: '12:00:01.002000', rttMicroseconds: 2000, symbol: 'AAPL' },
    ]);
    expect(stats).toEqual({ totalMessages: 5, hasLatency: 2, avgHopLatency: 449940, maxHopLatency: 897660, minHopLatency: 2220, avgRtt: 4215, totalRttPairs: 2 });
  });

  it('counts only FIX messages (regression: every line of text counted)', () => {
    const { messages, stats } = analyseLatency(`# session start\n${LOG}\n\nend of file`);
    expect(stats).toEqual(analyseLatency(LOG).stats);
    expect(messages[0].clOrdId).toBe('A1');
    expect(analyseLatency('not a fix log').messages).toEqual([]);
  });

  it('gives the same answer for SOH and ^A logs as for pipe logs (regression: only pipe worked)', () => {
    const strip = ({ messages, pairs, stats }) => ({ pairs, stats, messages: messages.map((m) => ({ ...m, content: null })) });
    const expected = strip(analyseLatency(LOG));
    expect(strip(analyseLatency(LOG.replaceAll('|', '\x01')))).toEqual(expected);
    expect(strip(analyseLatency(LOG.replaceAll('|', '^A')))).toEqual(expected);
  });

  it('does not treat a pipe inside a SOH value as a delimiter', () => {
    expect(detectDelimiter('58=a|b\x0110=1')).toBe('SOH');
  });

  it('handles a log too large to spread into Math.max', () => {
    const { stats } = analyseLatency(Array(150_000).fill('35=D|52=10:00:00.000001|60=10:00:00.000003|').join('\n'));
    expect(stats).toMatchObject({ totalMessages: 150_000, maxHopLatency: 2, minHopLatency: 2 });
  }, 30_000);

  it('thins a chart without losing its peaks', () => {
    const values = Array.from({ length: 100_000 }, () => 5);
    values[54_321] = 999;
    values[12_345] = 1;
    const picked = sampleExtremes(values, 2000);
    expect(picked.length).toBeLessThanOrEqual(2002);
    expect(picked).toEqual(expect.arrayContaining([0, 12_345, 54_321, 99_999]));
    expect(sampleExtremes([1, 2, 3], 2000)).toEqual([0, 1, 2]);
  });

  it('returns zeros for empty input and null for bad timestamps', () => {
    expect(analyseLatency('').stats).toMatchObject({ totalMessages: 0, maxHopLatency: 0, avgRtt: 0 });
    expect(parseTimestampMicros('20260613 12:00')).toBeNull();
    expect(parseTimestampMicros(undefined)).toBeNull();
  });
});
