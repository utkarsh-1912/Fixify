import { describe, expect, it } from 'vitest';
import { analyzeTicker, backtest, computeIndicators, hitRates, signalAt, walkForward, warmup, GRID } from '@/lib/strategyEngine';
import { calculateBollingerBands, calculateMACD, calculateRSI, calculateSMA } from '@/lib/indicators';
import { mulberry32 } from '@/lib/feedEngine';

const bars = (closes, spread = 0.5) => closes.map((close, i) => ({
  date: `d${String(i).padStart(4, '0')}`, open: i ? closes[i - 1] : close, close, high: Math.max(close, i ? closes[i - 1] : close) + spread, low: Math.min(close, i ? closes[i - 1] : close) - spread,
}));
const walk = (n, seed = 3) => {
  const r = mulberry32(seed);
  let p = 100;
  return bars(Array.from({ length: n }, (_, i) => (p = Math.max(5, p + Math.sin(i / 9) * 1.2 + (r() - 0.5) * 2))));
};
const only = (algo) => ({ sma: false, rsi: false, macd: false, bb: false, [algo]: true });
const FREE = { feeBps: 0, slippageBps: 0 };

describe('indicators', () => {
  it('agree with the hand-checked ones they replace', () => {
    const h = walk(200);
    const ind = computeIndicators(h);
    const close = (a, b) => a.forEach((v, i) => (v === null ? expect(b[i]).toBeNull() : expect(b[i]).toBeCloseTo(v, 1)));
    close(calculateSMA(h, 10), ind.smaShort);
    close(calculateRSI(h, 14), ind.rsi);
    close(calculateMACD(h).signalLine, ind.macd.signalLine);
    close(calculateBollingerBands(h).upper, ind.bb.upper);
  });
  it('keep their precision for very small prices', () => {
    const h = walk(120).map((b) => ({ ...b, open: b.open / 1e6, close: b.close / 1e6, high: b.high / 1e6, low: b.low / 1e6 }));
    expect(new Set(computeIndicators(h).bb.upper.filter(Boolean)).size).toBeGreaterThan(90);
    expect(analyzeTicker(h).recommendation.sl).toBeGreaterThan(0);
  });
});

describe('no looking ahead', () => {
  it('a signal is the same whatever happens afterwards', () => {
    const h = walk(200);
    for (const i of [60, 100, 150]) {
      const past = h.slice(0, i + 1);
      expect(signalAt(h, computeIndicators(h), i)).toEqual(signalAt(past, computeIndicators(past), i));
    }
  });
  it('trades at the open after the signal, never at the close that caused it', () => {
    const h = walk(400);
    const ind = computeIndicators(h);
    const { trades } = backtest(h);
    expect(trades.length).toBeGreaterThan(5);
    trades.forEach((t) => {
      const i = h.findIndex((b) => b.date === t.entryTime);
      expect(t.entryPrice).toBe(h[i].open);
      expect(signalAt(h, ind, i - 1).direction).toBe(t.action === 'BUY' ? 1 : -1);
    });
  });
});

describe('backtest', () => {
  // Flat, then one deep fall: RSI alone buys at the next open.
  const base = [...Array.from({ length: 30 }, (_, i) => 100 + (i % 2)), 90];
  const cfg = { activeAlgos: only('rsi'), ...FREE };
  it('a gap past the stop fills at the open, not at the stop', () => {
    const h = [...bars(base), { date: 'e1', open: 90, high: 91, low: 89, close: 90 }, { date: 'e2', open: 50, high: 51, low: 49, close: 50 }];
    const [t] = backtest(h, cfg).trades;
    expect([t.entryPrice, t.exitPrice, t.reason]).toEqual([90, 50, 'Stop Loss']);
  });
  it('a bar that touches both levels counts as a loss', () => {
    const h = [...bars(base), { date: 'e1', open: 90, high: 200, low: 10, close: 90 }];
    expect(backtest(h, cfg).trades[0].reason).toBe('Stop Loss');
  });
  it('the books balance and costs only ever hurt', () => {
    const h = walk(400);
    const free = backtest(h, FREE);
    const paid = backtest(h);
    expect(free.endCapital - free.startCapital).toBeCloseTo(free.trades.reduce((a, t) => a + t.pnl, 0), 6);
    expect(paid.netProfit).toBeLessThan(free.netProfit);
    expect(paid.maxDrawdownPct).toBeGreaterThan(0);
    expect(backtest(h)).toEqual(paid);
  });
  it('reports buy-and-hold over the same days', () => {
    const h = bars(Array.from({ length: 101 }, (_, i) => 100 + i));
    const r = backtest(h, FREE);
    const start = warmup() + 1;
    expect(r.buyHoldPct).toBeCloseTo((h.at(-1).close / h[start].open - 1) * 100, 1);
  });
  it('opposite votes cancel out, and nonsense settings do not break it', () => {
    const flat = bars(Array(60).fill(100), 0).concat({ date: 'z', open: 100, high: 100, low: 90, close: 90 });
    const c = { rsiOverbought: 0, rsiOversold: -1, activeAlgos: { sma: false, rsi: true, macd: false, bb: true } };
    expect(analyzeTicker(flat, c)).toMatchObject({ sentiment: 'HOLD', signals: { rsi: { action: 'SELL' }, bb: { action: 'BUY' } } });
    expect(() => backtest(walk(200), { smaShortPeriod: -4, smaLongPeriod: 'x', rsiPeriod: 0 })).not.toThrow();
  });
  it('copes with short and flat data', () => {
    expect(backtest(walk(10)).totalTrades).toBe(0);
    expect(analyzeTicker(walk(10))).toMatchObject({ sentiment: 'HOLD', tooShort: true });
    expect(analyzeTicker(bars(Array(80).fill(100), 0)).sentiment).toBe('HOLD');
  });
});

describe('hit rate', () => {
  it('stays empty until there are enough signals', () => {
    const r = hitRates([walk(80)]);
    expect(r.BUY.rate).toBeNull();
    expect(r.BUY.count).toBeLessThan(20);
  });
  it('is near a coin toss on pure noise, with an interval around it', () => {
    const noise = Array.from({ length: 40 }, (_, s) => {
      const r = mulberry32(s + 1);
      let p = 100;
      return bars(Array.from({ length: 400 }, () => (p *= 1 + (r() - 0.5) * 0.03)), 0.2);
    });
    const { BUY, SELL } = hitRates(noise, FREE);
    for (const side of [BUY, SELL]) {
      expect(side.count).toBeGreaterThan(90);
      expect(side.rate).toBeGreaterThan(42);
      expect(side.rate).toBeLessThan(58);
      expect(side.low).toBeLessThan(side.rate);
      expect(side.high).toBeGreaterThan(side.rate);
    }
  });
});

describe('walk forward', () => {
  it('refuses short data', () => expect(walkForward(walk(120))).toBeNull());
  it('tests settings only on days after the ones they were picked on', () => {
    const h = walk(500);
    const r = walkForward(h);
    expect(r.rows).toHaveLength(4);
    r.rows.slice(1).forEach((row, i) => expect(row.from > r.rows[i].to).toBe(true));
    // Changing the future must not change which settings an earlier fold picked, nor its result.
    const changed = h.map((b) => (b.date > r.rows[1].to ? { ...b, open: b.open * 3, close: b.close * 3, high: b.high * 3, low: b.low * 3 } : b));
    expect(walkForward(changed).rows.slice(0, 2)).toEqual(r.rows.slice(0, 2));
  });
  it('is quick enough to run on a click', () => {
    const began = performance.now();
    walkForward(walk(1260));
    expect(performance.now() - began).toBeLessThan(3000);
    expect(GRID.length).toBeGreaterThan(5);
  });
});
