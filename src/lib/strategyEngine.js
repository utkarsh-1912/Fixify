// Signals, backtests and out-of-sample tests for daily price bars. Pure, no UI.
// One rule runs through all of it: a decision made on a bar's close trades at the next bar's open.

export const DEFAULTS = {
  rsiPeriod: 14, rsiOverbought: 70, rsiOversold: 30,
  smaShortPeriod: 10, smaLongPeriod: 30,
  bBandsPeriod: 20, bBandsStdDev: 2,
  macdFast: 12, macdSlow: 26, macdSignal: 9,
  signalWindow: 3, // a crossing keeps its vote for this many bars, so indicators need not agree on one exact day
  atrPeriod: 14, stopAtr: 2, targetAtr: 4,
  feeBps: 1, slippageBps: 5, initialCapital: 10000,
  activeAlgos: { sma: true, rsi: true, macd: true, bb: true },
};
export const MIN_SAMPLE = 20;
export const HORIZON = 5;
const ALGOS = ['sma', 'rsi', 'macd', 'bb'];

const settle = (config = {}) => {
  const given = Object.fromEntries(Object.entries(config).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  // Saved or half-typed settings must not produce a zero or negative number of bars.
  for (const key of Object.keys(given)) if (/Period$|^macd|^signalWindow$/.test(key)) given[key] = Math.max(1, Math.round(Number(given[key])) || DEFAULTS[key]);
  return { ...DEFAULTS, ...given, activeAlgos: { ...DEFAULTS.activeAlgos, ...given.activeAlgos } };
};
const round = (n, places = 2) => Number(n.toFixed(places));
const priceRound = (n) => (Math.abs(n) >= 1 ? round(n, 2) : Number(n.toPrecision(4)));

// ---- Indicators. Each returns one value per bar, null until it has enough bars. ----

function rolling(values, period) {
  const mean = [];
  const deviation = [];
  for (let i = 0; i < values.length; i++) {
    const part = i < period - 1 ? null : values.slice(i - period + 1, i + 1);
    if (!part || part.includes(null)) { mean.push(null); deviation.push(null); continue; }
    const m = part.reduce((a, b) => a + b, 0) / period;
    mean.push(m);
    deviation.push(Math.sqrt(part.reduce((a, b) => a + (b - m) ** 2, 0) / period));
  }
  return { mean, deviation };
}

function ema(values, period) {
  const out = new Array(values.length).fill(null);
  const first = values.findIndex((v) => v !== null);
  const seedAt = first + period - 1;
  if (first < 0 || seedAt >= values.length) return out;
  out[seedAt] = values.slice(first, seedAt + 1).reduce((a, b) => a + b, 0) / period;
  const k = 2 / (period + 1);
  for (let i = seedAt + 1; i < values.length; i++) out[i] = out[i - 1] + k * (values[i] - out[i - 1]);
  return out;
}

/** Wilder's average: the first value is a plain mean, later ones move by 1/period. */
function wilder(values, period, from) {
  const out = new Array(values.length).fill(null);
  const seedAt = from + period - 1;
  if (seedAt >= values.length) return out;
  out[seedAt] = values.slice(from, seedAt + 1).reduce((a, b) => a + b, 0) / period;
  for (let i = seedAt + 1; i < values.length; i++) out[i] = (out[i - 1] * (period - 1) + values[i]) / period;
  return out;
}

export function computeIndicators(history, config) {
  const c = settle(config);
  const close = history.map((b) => b.close);
  const moves = close.map((v, i) => (i ? v - close[i - 1] : 0));
  const gain = wilder(moves.map((m) => Math.max(m, 0)), c.rsiPeriod, 1);
  const loss = wilder(moves.map((m) => Math.max(-m, 0)), c.rsiPeriod, 1);
  const rsi = gain.map((g, i) => (g === null ? null : loss[i] === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / loss[i])));
  const fast = ema(close, c.macdFast);
  const slow = ema(close, c.macdSlow);
  const macdLine = fast.map((f, i) => (f === null || slow[i] === null ? null : f - slow[i]));
  const signalLine = ema(macdLine, c.macdSignal);
  const band = rolling(close, c.bBandsPeriod);
  const ranges = history.map((b, i) => {
    const high = b.high ?? b.close;
    const low = b.low ?? b.close;
    return i ? Math.max(high - low, Math.abs(high - close[i - 1]), Math.abs(low - close[i - 1])) : high - low;
  });
  return {
    smaShort: rolling(close, c.smaShortPeriod).mean,
    smaLong: rolling(close, c.smaLongPeriod).mean,
    rsi,
    macd: { macdLine, signalLine, histogram: macdLine.map((m, i) => (m === null || signalLine[i] === null ? null : m - signalLine[i])) },
    bb: {
      middle: band.mean,
      upper: band.mean.map((m, i) => (m === null ? null : m + c.bBandsStdDev * band.deviation[i])),
      lower: band.mean.map((m, i) => (m === null ? null : m - c.bBandsStdDev * band.deviation[i])),
    },
    atr: wilder(ranges, c.atrPeriod, 0),
  };
}

// ---- Signals ----

/** +1 when a crossed above b within the last `window` bars, -1 when below, 0 when neither. The latest crossing wins. */
function crossing(a, b, i, window) {
  for (let j = i; j > i - window && j > 0; j--) {
    if ([a[j], b[j], a[j - 1], b[j - 1]].includes(null)) return 0;
    const now = Math.sign(a[j] - b[j]);
    const before = Math.sign(a[j - 1] - b[j - 1]);
    if (now !== 0 && now !== before) return now;
  }
  return 0;
}

const VOTE = { 1: 'BUY', '-1': 'SELL', 0: 'HOLD' };

/** What each active indicator says on bar i, and the combined view. Uses no bar after i. */
export const signalAt = (history, ind, i, config) => decide(history, ind, i, settle(config));

function decide(history, ind, i, c) {
  const close = history[i].close;
  const votes = {};
  if (c.activeAlgos.sma && ind.smaLong[i] !== null) {
    const v = crossing(ind.smaShort, ind.smaLong, i, c.signalWindow);
    votes.sma = [v, v ? `Short average crossed ${v > 0 ? 'above' : 'below'} the long one` : `Short average is ${ind.smaShort[i] >= ind.smaLong[i] ? 'above' : 'below'} the long one`];
  }
  if (c.activeAlgos.rsi && ind.rsi[i] !== null) {
    const v = ind.rsi[i] <= c.rsiOversold ? 1 : ind.rsi[i] >= c.rsiOverbought ? -1 : 0;
    votes.rsi = [v, `RSI ${ind.rsi[i].toFixed(1)}${v ? (v > 0 ? ', oversold' : ', overbought') : ''}`];
  }
  if (c.activeAlgos.macd && ind.macd.signalLine[i] !== null) {
    const v = crossing(ind.macd.macdLine, ind.macd.signalLine, i, c.signalWindow);
    votes.macd = [v, v ? `MACD crossed ${v > 0 ? 'above' : 'below'} its signal line` : `MACD is ${ind.macd.histogram[i] >= 0 ? 'above' : 'below'} its signal line`];
  }
  if (c.activeAlgos.bb && ind.bb.upper[i] !== null && ind.bb.upper[i] > ind.bb.lower[i]) {
    const v = close <= ind.bb.lower[i] ? 1 : close >= ind.bb.upper[i] ? -1 : 0;
    votes.bb = [v, v ? `Price is ${v > 0 ? 'below the lower' : 'above the upper'} band` : 'Price is inside the bands'];
  }
  const cast = Object.values(votes).map(([v]) => v);
  const score = cast.length ? cast.reduce((a, b) => a + b, 0) / cast.length : 0; // -1 to 1; opposite votes cancel out
  const strength = Math.abs(score) >= 0.75 ? 'STRONG ' : '';
  const sentiment = Math.abs(score) >= 0.5 ? `${strength}${score > 0 ? 'BUY' : 'SELL'}` : 'HOLD';
  return {
    sentiment, score, direction: sentiment === 'HOLD' ? 0 : Math.sign(score),
    signals: Object.fromEntries(Object.entries(votes).map(([k, [v, detail]]) => [k, { action: VOTE[v], detail }])),
  };
}

const openOf = (bar, previous) => (bar.open > 0 ? bar.open : previous.close);

/** Bars needed before every active indicator has a value. */
export function warmup(config) {
  const c = settle(config);
  const need = { sma: c.smaLongPeriod, rsi: c.rsiPeriod + 1, macd: c.macdSlow + c.macdSignal - 1, bb: c.bBandsPeriod };
  return Math.max(c.atrPeriod, ...ALGOS.filter((a) => c.activeAlgos[a]).map((a) => need[a]));
}

/** The latest signal, in the shape the page draws. */
export function analyzeTicker(history, config) {
  const c = settle(config);
  const last = history.length - 1;
  if (last < warmup(c)) {
    return { sentiment: 'HOLD', score: 0, signals: {}, indicators: {}, tooShort: true, recommendation: { entryMin: 0, entryMax: 0, sl: 0, tp: 0 } };
  }
  const ind = computeIndicators(history, c);
  const { sentiment, score, direction, signals } = signalAt(history, ind, last, c);
  const price = history[last].close;
  const side = direction || 1;
  const atr = ind.atr[last];
  return {
    sentiment, score, signals,
    indicators: {
      smaShort: ind.smaShort[last], smaLong: ind.smaLong[last], rsi: ind.rsi[last],
      macdLine: ind.macd.macdLine[last], macdSignal: ind.macd.signalLine[last], macdHist: ind.macd.histogram[last],
      bbUpper: ind.bb.upper[last], bbLower: ind.bb.lower[last], bbMiddle: ind.bb.middle[last], atr,
    },
    historyArrays: { smaShort: ind.smaShort, smaLong: ind.smaLong, rsi: ind.rsi, macd: ind.macd, bb: ind.bb },
    recommendation: {
      entryMin: priceRound(price - atr * 0.1), entryMax: priceRound(price + atr * 0.1),
      sl: priceRound(Math.max(price - side * c.stopAtr * atr, 0)), tp: priceRound(Math.max(price + side * c.targetAtr * atr, 0)),
    },
  };
}

/** Indicators and the direction (1, -1 or 0) decided on every bar, worked out once and shared by all runs. */
function prepare(history, c) {
  const ind = computeIndicators(history, c);
  const first = warmup(c);
  return { ind, directions: history.map((_, i) => (i < first ? 0 : decide(history, ind, i, c).direction)) };
}

// ---- Backtest ----

/**
 * Trades bars [from, to). Indicators may look at bars before `from`, never after the decision bar.
 * When a bar touches both the stop and the target, the stop counts: the order within a day is unknown.
 */
export function backtest(history, config, { from = 0, to = history.length, prepared = null } = {}) {
  const c = settle(config);
  const { ind: indicators, directions } = prepared ?? prepare(history, c);
  const rate = (c.feeBps + c.slippageBps) / 10000;
  const start = Math.max(from, warmup(c) + 1);
  const trades = [];
  let capital = c.initialCapital;
  let open = null;
  let peak = capital;
  let maxDrawdown = 0;
  let barsHeld = 0;

  const close = (price, date, reason) => {
    const gross = open.side * open.quantity * (price - open.entryPrice);
    const cost = rate * open.quantity * (price + open.entryPrice);
    capital += gross - cost;
    trades.push({
      action: open.side > 0 ? 'BUY' : 'SELL', entryPrice: open.entryPrice, entryTime: open.entryTime, quantity: open.quantity,
      sl: open.sl, tp: open.tp, exitPrice: price, exitTime: date, pnl: gross - cost, capitalAfter: capital, reason,
    });
    open = null;
  };

  for (let i = start; i < to; i++) {
    const bar = history[i];
    const opening = openOf(bar, history[i - 1]);
    const direction = directions[i - 1]; // decided on yesterday's close
    if (open && direction && direction !== open.side) close(opening, bar.date, 'Opposite signal');
    if (!open && direction && capital > 0) {
      const atr = indicators.atr[i - 1];
      open = {
        side: direction, entryPrice: opening, entryTime: bar.date, quantity: capital / opening,
        sl: opening - direction * c.stopAtr * atr, tp: opening + direction * c.targetAtr * atr,
      };
    }
    if (open) {
      barsHeld += 1;
      const { side, sl, tp } = open;
      const worst = side > 0 ? bar.low ?? bar.close : bar.high ?? bar.close;
      const best = side > 0 ? bar.high ?? bar.close : bar.low ?? bar.close;
      // A bar that opens past the stop or target fills at the open, not at the better or worse level.
      if (side * (worst - sl) <= 0) close(side * (opening - sl) <= 0 ? opening : sl, bar.date, 'Stop Loss');
      else if (side * (best - tp) >= 0) close(side * (opening - tp) >= 0 ? opening : tp, bar.date, 'Take Profit');
    }
    if (open && i === to - 1) close(bar.close, bar.date, 'End of data');
    const equity = open ? capital + open.side * open.quantity * (bar.close - open.entryPrice) : capital;
    peak = Math.max(peak, equity);
    maxDrawdown = Math.max(maxDrawdown, (peak - equity) / peak);
  }

  const wins = trades.filter((t) => t.pnl > 0);
  const won = wins.reduce((a, t) => a + t.pnl, 0);
  const lost = trades.filter((t) => t.pnl < 0).reduce((a, t) => a - t.pnl, 0);
  const days = Math.max(to - start, 0);
  const held = days > 0 ? (history[to - 1].close * (1 - rate)) / (openOf(history[start], history[start - 1]) * (1 + rate)) - 1 : 0;
  return {
    trades, totalTrades: trades.length, profitableTrades: wins.length,
    winRate: trades.length ? round((wins.length / trades.length) * 100, 1) : 0,
    profitFactor: lost > 0 ? round(won / lost) : won > 0 ? Infinity : 0,
    startCapital: c.initialCapital, endCapital: capital, netProfit: capital - c.initialCapital,
    returnPct: round((capital / c.initialCapital - 1) * 100), buyHoldPct: round(held * 100),
    maxDrawdownPct: round(maxDrawdown * 100), exposurePct: days ? round((barsHeld / days) * 100, 1) : 0, days,
  };
}

// ---- How often a signal was right ----

/** 95% Wilson interval, which stays sensible for small samples. */
function wilson(hits, n) {
  const z = 1.96;
  const p = hits / n;
  const middle = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const half = (z / (1 + (z * z) / n)) * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, middle - half), Math.min(1, middle + half)];
}

/**
 * Past signals across all given histories: how often did the price move the signalled way, after costs,
 * from the next open to the close `horizon` bars on? A run of the same signal counts once.
 * Returns { BUY, SELL }, each { hits, count, rate, low, high }; rate is null below MIN_SAMPLE.
 */
export function hitRates(histories, config, horizon = HORIZON) {
  const c = settle(config);
  const rate = (c.feeBps + c.slippageBps) / 10000;
  const tally = { BUY: [0, 0], SELL: [0, 0] };
  for (const history of histories) {
    const { directions } = prepare(history, c);
    let last = { direction: 0, at: -Infinity };
    for (let i = warmup(c); i + horizon < history.length; i++) {
      const direction = directions[i];
      if (!direction || (direction === last.direction && i - last.at <= horizon)) continue;
      last = { direction, at: i };
      const entry = openOf(history[i + 1], history[i]);
      const move = direction * (history[i + horizon].close / entry - 1) - 2 * rate;
      const t = tally[direction > 0 ? 'BUY' : 'SELL'];
      t[1] += 1;
      if (move > 0) t[0] += 1;
    }
  }
  const summary = ([hits, count]) => {
    if (count < MIN_SAMPLE) return { hits, count, rate: null, low: null, high: null };
    const [low, high] = wilson(hits, count);
    return { hits, count, rate: round((hits / count) * 100, 0), low: round(low * 100, 0), high: round(high * 100, 0) };
  };
  return { BUY: summary(tally.BUY), SELL: summary(tally.SELL) };
}

// ---- Tuning on earlier data, scoring on later data ----

export const GRID = [5, 10, 20].flatMap((smaShortPeriod) => [30, 50].flatMap((smaLongPeriod) =>
  [[30, 70], [35, 65]].map(([rsiOversold, rsiOverbought]) => ({ smaShortPeriod, smaLongPeriod, rsiOversold, rsiOverbought }))));

/**
 * Splits the later part of the data into folds. For each fold the best settings on all earlier bars are
 * picked, then traded on that fold, which they have never seen. Returns null when there is too little data.
 */
export function walkForward(history, config, { folds = 4, grid = GRID } = {}) {
  const c = settle(config);
  const candidates = grid.map((g) => ({ ...c, ...g }));
  const longest = Math.max(...candidates.map(warmup));
  const firstTest = Math.max(longest + 60, Math.floor(history.length * 0.4));
  const size = Math.floor((history.length - firstTest) / folds);
  if (size < 20) return null;
  const ready = candidates.map((candidate) => ({ candidate, prepared: prepare(history, candidate) }));
  const rows = [];
  for (let f = 0; f < folds; f++) {
    const from = firstTest + f * size;
    const to = f === folds - 1 ? history.length : from + size;
    const scored = ready.map((p) => ({ ...p, train: backtest(history, p.candidate, { from: longest + 1, to: from, prepared: p.prepared }) }));
    const best = scored.reduce((a, b) => (b.train.returnPct > a.train.returnPct ? b : a));
    const test = backtest(history, best.candidate, { from, to, prepared: best.prepared });
    rows.push({
      from: history[from].date, to: history[to - 1].date,
      settings: Object.fromEntries(Object.keys(grid[0]).map((k) => [k, best.candidate[k]])),
      trainPct: best.train.returnPct, testPct: test.returnPct, buyHoldPct: test.buyHoldPct, trades: test.totalTrades, maxDrawdownPct: test.maxDrawdownPct,
    });
  }
  const compound = (key) => round((rows.reduce((a, r) => a * (1 + r[key] / 100), 1) - 1) * 100);
  return { rows, testPct: compound('testPct'), buyHoldPct: compound('buyHoldPct'), trades: rows.reduce((a, r) => a + r.trades, 0) };
}
