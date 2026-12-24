import { getTagValue } from './fixParser';

const MSG_TYPE_NAMES = {
  0: 'Heartbeat',
  1: 'Test Request',
  2: 'Resend Request',
  3: 'Reject',
  4: 'Sequence Reset',
  5: 'Logout',
  8: 'Execution Report',
  9: 'Order Cancel Reject',
  A: 'Logon',
  D: 'New Order Single',
  F: 'Order Cancel Request',
  G: 'Order Cancel/Replace Request',
  H: 'Order Status Request',
  J: 'Allocation Instruction',
  W: 'Market Data Snapshot',
  X: 'Market Data Incremental',
};

const pad = (n, width) => String(n).padStart(width, '0');

/** YYYYMMDD-HH:MM:SS[.fraction] or HH:MM:SS[.fraction] to microseconds since the epoch; null if invalid. */
export function parseTimestampMicros(ts) {
  const m = /^(?:(\d{4})(\d{2})(\d{2})-)?(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?$/.exec(ts || '');
  if (!m) return null;
  const [, y, mo, d, hh, mm, ss, fraction = ''] = m;
  const micros = parseInt(fraction.padEnd(6, '0').slice(0, 6), 10);
  // Logs without a date only need a common day to be comparable.
  const epochMs = Date.UTC(y ? +y : 2026, mo ? +mo - 1 : 0, d ? +d : 1, +hh, +mm, +ss);
  if (Number.isNaN(epochMs)) return null;
  return { totalMicroseconds: epochMs * 1000 + micros, formattedTime: `${hh}:${mm}:${ss}.${pad(micros, 6)}` };
}

/** SOH wins when present, because a SOH-delimited log may contain "|" inside its values. */
export function detectDelimiter(text) {
  if (text.includes('\x01')) return 'SOH';
  return !text.includes('|') && text.includes('^A') ? 'SOH' : '|';
}

/** Indices of at most about maxPoints values, keeping the lowest and highest of each stretch. */
export function sampleExtremes(values, maxPoints) {
  if (values.length <= maxPoints) return values.map((_, i) => i);
  const picked = new Set([0, values.length - 1]);
  const buckets = Math.floor(maxPoints / 2);
  for (let b = 0; b < buckets; b++) {
    const start = Math.floor((b * values.length) / buckets);
    const end = Math.floor(((b + 1) * values.length) / buckets);
    let low = start;
    let high = start;
    for (let i = start; i < end; i++) {
      if (values[i] < values[low]) low = i;
      if (values[i] > values[high]) high = i;
    }
    picked.add(low).add(high);
  }
  return [...picked].sort((a, b) => a - b);
}

function summarise(values) {
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  // A loop, because Math.max(...values) overflows the stack on large logs.
  for (const v of values) {
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return values.length ? { count: values.length, avg: Math.round(sum / values.length), min, max } : { count: 0, avg: 0, min: 0, max: 0 };
}

export const rangeOf = summarise;

export function analyseLatency(text) {
  const delimiter = detectDelimiter(text);
  const messages = [];
  const requests = new Map();

  text.split(/\r?\n/).filter(Boolean).forEach((line, index) => {
    const tag = (n) => getTagValue(line, n, delimiter);
    const msgType = tag('35');
    if (!msgType) return; // a comment or other text between messages
    const sendingTime = tag('52');
    const transactTime = tag('60');
    const parsedSend = parseTimestampMicros(sendingTime);
    const parsedTransact = parseTimestampMicros(transactTime);
    const message = {
      id: `msg-${index}`,
      seqNum: tag('34') || `${index + 1}`,
      msgType,
      msgTypeName: MSG_TYPE_NAMES[msgType] || `Other (${msgType})`,
      sendingTime,
      transactTime,
      parsedSend,
      parsedTransact,
      hopLatency: parsedSend && parsedTransact ? Math.abs(parsedTransact.totalMicroseconds - parsedSend.totalMicroseconds) : null,
      clOrdId: tag('11'),
      sender: tag('49'),
      target: tag('56'),
      content: line,
    };
    messages.push(message);
    if (message.clOrdId && ['D', 'F', 'G'].includes(msgType)) requests.set(message.clOrdId, message);
  });

  const pairs = [];
  for (const message of messages) {
    if (!message.clOrdId || !['8', '9'].includes(message.msgType)) continue;
    const request = requests.get(message.clOrdId);
    if (!request?.parsedSend || !message.parsedSend) continue;
    const rtt = message.parsedSend.totalMicroseconds - request.parsedSend.totalMicroseconds;
    if (rtt <= 0) continue;
    pairs.push({
      clOrdId: message.clOrdId,
      requestSeq: request.seqNum,
      responseSeq: message.seqNum,
      reqTime: request.parsedSend.formattedTime,
      respTime: message.parsedSend.formattedTime,
      rttMicroseconds: rtt,
      symbol: getTagValue(message.content, '55', delimiter) || 'N/A',
    });
    message.rttMicroseconds = rtt;
  }

  const hop = summarise(messages.map((m) => m.hopLatency).filter((v) => v !== null));
  const rtt = summarise(pairs.map((p) => p.rttMicroseconds));
  return {
    messages,
    pairs,
    stats: {
      totalMessages: messages.length,
      hasLatency: hop.count,
      avgHopLatency: hop.avg,
      maxHopLatency: hop.max,
      minHopLatency: hop.min,
      avgRtt: rtt.avg,
      totalRttPairs: rtt.count,
    },
  };
}
