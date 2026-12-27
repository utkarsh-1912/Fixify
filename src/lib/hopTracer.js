// Follows orders through several FIX connections (hops) of one log, by ClOrdID, OrderID, ExecID and links made by hand. No React here.
import { validateFIXMessage } from './fixParser';
import { sentAt } from './sessionBook';

export const SLOW_MS = 8;

const parseTime = (text) => {
  const time = text ? sentAt({ tags: { 52: text } }) ?? Date.parse(text) : NaN;
  return Number.isNaN(time) ? null : time;
};
/** Differences of fractional milliseconds pick up rounding noise; microseconds are the finest FIX clock in use here. */
const gap = (ms) => Math.max(0, Math.round(ms * 1000) / 1000);

const parseLogs = (rawText, activeConfigs) => {
  if (!rawText) return [];
  return rawText
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.includes('8=FIX'))
    .map((raw, index) => {
      const fixStart = raw.indexOf('8=FIX');
      const fixRaw = fixStart !== -1 ? raw.substring(fixStart) : raw;
      const parsed = validateFIXMessage(fixRaw, undefined, { light: true });
      if (!parsed) return null;

      const sender = parsed.tags['49'] || '';
      const target = parsed.tags['56'] || '';
      
      const key1 = `${sender} ⟷ ${target}`;
      const key2 = `${target} ⟷ ${sender}`;
      let matchedConfig = activeConfigs.find(c => c.key === key1 || c.key === key2);
      
      return {
        id: `msg-${index}`,
        raw: fixRaw,
        parsed,
        time: parseTime(parsed.tags['52']),
        clOrdID: parsed.tags['11'] || '',
        origClOrdID: parsed.tags['41'] || '',
        orderID: parsed.tags['37'] || '',
        execID: parsed.tags['17'] || '',
        msgType: parsed.tags['35'] || '',
        msgTypeName: parsed.msgTypeName || 'Unknown',
        sender,
        target,
        symbol: parsed.tags['55'] || '',
        connectionKey: matchedConfig ? matchedConfig.key : null,
        configName: matchedConfig ? matchedConfig.name : `${sender} ⟷ ${target}`
      };
    })
    .filter(Boolean);
};

/** The connections of a log, keeping the names, order and switches of `prev`. Returns `prev` itself when nothing changed. */
export function discoverConnections(rawLogs, prev) {
  const uniqueConnsMap = new Map();
  rawLogs.split('\n').forEach(line => {
    if (!line.includes('8=FIX')) return;
    const fixStart = line.indexOf('8=FIX');
    const fixRaw = fixStart !== -1 ? line.substring(fixStart) : line;
    const parsed = validateFIXMessage(fixRaw, undefined, { light: true });
    if (parsed) {
      const sender = parsed.tags['49'] || '';
      const target = parsed.tags['56'] || '';
      if (sender && target) {
        const sorted = [sender, target].sort();
        const key = `${sorted[0]} ⟷ ${sorted[1]}`;
        if (!uniqueConnsMap.has(key)) {
          uniqueConnsMap.set(key, { sender: sorted[0], target: sorted[1] });
        }
      }
    }
  });

  const next = [...prev];
  let updated = false;
  const existingKeys = new Set(next.map(c => c.key));
  let orderMax = next.reduce((mx, c) => Math.max(mx, c.order), 0);

  uniqueConnsMap.forEach((val, key) => {
    if (!existingKeys.has(key)) {
      orderMax += 1;
      let defaultName = `Hop ${orderMax}`;
      if (key.includes('CLIENT') && key.includes('GW')) defaultName = `Hop ${orderMax}: Client Gateway`;
      else if (key.includes('GW') && key.includes('OMS')) defaultName = `Hop ${orderMax}: OMS Router`;
      else if (key.includes('OMS') && key.includes('EXCH')) defaultName = `Hop ${orderMax}: Exchange Venue`;
      next.push({ key, sender: val.sender, target: val.target, name: defaultName, order: orderMax, enabled: true });
      updated = true;
    }
  });

  const filteredNext = next.filter(c => uniqueConnsMap.has(c.key));
  if (filteredNext.length !== next.length) updated = true;
  filteredNext.sort((a, b) => a.order - b.order);
  return (updated || filteredNext.length !== prev.length) ? filteredNext : prev;
}

/** { correlationChains, allParsedMessages }: one chain per order, with its messages per hop and the delay between hops. */
export function traceOrders(rawLogs, connections, manualLinks = [], slowMs = SLOW_MS) {
  const trackedConfigs = connections.filter(c => c.enabled).sort((a, b) => a.order - b.order);
  if (trackedConfigs.length === 0 || !rawLogs) return { correlationChains: [], allParsedMessages: [] };

  const allMsgs = parseLogs(rawLogs, trackedConfigs);
  if (allMsgs.length === 0) return { correlationChains: [], allParsedMessages: allMsgs };

  // Build a lookup for manual links so we can assign connectionKey to unmatched messages
  // A manually-linked message with no connectionKey gets synthesized into the hop based on
  // the other side of the link that does have a connectionKey.
  const msgById = Object.fromEntries(allMsgs.map(m => [m.id, m]));

  // Resolve synthetic connection keys for manually linked messages that lack one
  const resolvedMsgs = allMsgs.map(m => ({ ...m })); // shallow clone array
  let changed = true;
  while (changed) {
    changed = false;
    manualLinks.forEach(link => {
      const mA = resolvedMsgs.find(m => m.id === link.idA);
      const mB = resolvedMsgs.find(m => m.id === link.idB);
      if (!mA || !mB) return;
      // If one side has no connectionKey, inherit the other side's
      if (mA.connectionKey && !mB.connectionKey) {
        mB.connectionKey = mA.connectionKey;
        changed = true;
      } else if (mB.connectionKey && !mA.connectionKey) {
        mA.connectionKey = mB.connectionKey;
        changed = true;
      }
    });
  }

  // Use all messages that now have a connectionKey (including synthesized ones)
  const filteredMsgs = resolvedMsgs.filter(m => m.connectionKey !== null);
  if (filteredMsgs.length === 0) return { correlationChains: [], allParsedMessages: allMsgs };

  // DSU
  const parent = {};
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const union = (x, y) => { const rX = find(x), rY = find(y); if (rX !== rY) parent[rX] = rY; };

  filteredMsgs.forEach(m => { parent[m.id] = m.id; });

  const byClOrdID = {}, byOrderID = {}, byExecID = {};
  filteredMsgs.forEach(m => {
    if (m.clOrdID) { if (!byClOrdID[m.clOrdID]) byClOrdID[m.clOrdID] = []; byClOrdID[m.clOrdID].push(m.id); }
    if (m.origClOrdID) { if (!byClOrdID[m.origClOrdID]) byClOrdID[m.origClOrdID] = []; byClOrdID[m.origClOrdID].push(m.id); }
    if (m.orderID) { if (!byOrderID[m.orderID]) byOrderID[m.orderID] = []; byOrderID[m.orderID].push(m.id); }
    if (m.execID) { if (!byExecID[m.execID]) byExecID[m.execID] = []; byExecID[m.execID].push(m.id); }
  });

  Object.values(byClOrdID).forEach(list => { for (let i = 1; i < list.length; i++) union(list[0], list[i]); });
  Object.values(byOrderID).forEach(list => { for (let i = 1; i < list.length; i++) union(list[0], list[i]); });
  Object.values(byExecID).forEach(list => { for (let i = 1; i < list.length; i++) union(list[0], list[i]); });

  // Apply manual links — union regardless of connectionKey match
  manualLinks.forEach(link => {
    if (parent[link.idA] !== undefined && parent[link.idB] !== undefined) {
      union(link.idA, link.idB);
    }
  });

  const groups = {};
  filteredMsgs.forEach(m => {
    const root = find(m.id);
    if (!groups[root]) groups[root] = [];
    groups[root].push(m);
  });

  const chains = Object.entries(groups).map(([rootId, msgs]) => {
    msgs.sort((a, b) => {
      if (a.time === null) return 1;
      if (b.time === null) return -1;
      return a.time - b.time;
    });

    const reqTypes = ['D', 'F', 'G'];
    let baseMsg = msgs.find(m => reqTypes.includes(m.msgType)) || msgs[0];
    const baseClOrdID = baseMsg.clOrdID || baseMsg.origClOrdID || msgs.find(m => m.clOrdID)?.clOrdID || 'Unknown_ID';
    const symbol = msgs.find(m => m.symbol)?.symbol || 'N/A';

    const msgsByConn = {};
    msgs.forEach(m => {
      if (!msgsByConn[m.connectionKey]) msgsByConn[m.connectionKey] = [];
      msgsByConn[m.connectionKey].push(m);
    });

    const hopTrace = trackedConfigs.map(cfg => {
      const hopMsgs = msgsByConn[cfg.key] || [];
      const request = hopMsgs.find(m => reqTypes.includes(m.msgType)) || hopMsgs[0] || null;
      const execution = hopMsgs.find(m => m.msgType === '8') || (hopMsgs.length > 1 ? hopMsgs[hopMsgs.length - 1] : null) || null;
      return { config: cfg, messages: hopMsgs, request, execution };
    });

    const latencies = [];
    for (let i = 0; i < hopTrace.length - 1; i++) {
      const hC = hopTrace[i], hN = hopTrace[i + 1];
      let delay = null;
      if (hC.request && hN.request && hC.request.time !== null && hN.request.time !== null) {
        delay = hN.request.time - hC.request.time;
      } else if (hC.messages.length > 0 && hN.messages.length > 0) {
        const tC = hC.messages.reduce((min, m) => (m.time !== null && m.time < min ? m.time : min), Infinity);
        const tN = hN.messages.reduce((min, m) => (m.time !== null && m.time < min ? m.time : min), Infinity);
        if (isFinite(tC) && isFinite(tN)) delay = tN - tC;
      }
      latencies.push({ fromHop: hC.config.name, toHop: hN.config.name, delay: delay !== null ? gap(delay) : null });
    }

    let totalRtt = null;
    const hop1 = hopTrace[0];
    if (hop1?.request && hop1?.execution && hop1.request.time !== null && hop1.execution.time !== null) {
      totalRtt = gap(hop1.execution.time - hop1.request.time);
    } else {
      const validTimes = msgs.map(m => m.time).filter(t => t !== null);
      if (validTimes.length > 1) totalRtt = gap(validTimes.reduce((a, b) => Math.max(a, b)) - validTimes.reduce((a, b) => Math.min(a, b)));
    }

    return {
      id: `chain-${baseClOrdID}-${rootId}`,
      symbol, clOrdID: baseClOrdID, orderTime: baseMsg.time,
      messages: msgs, hopTrace, latencies, totalRtt,
      isComplete: hopTrace.every(ht => ht.messages.length > 0) && hopTrace[0]?.execution !== null,
      hasBottleneck: latencies.some(l => l.delay !== null && l.delay > slowMs)
    };
  });

  chains.sort((a, b) => {
    if (a.orderTime === null) return 1;
    if (b.orderTime === null) return -1;
    return a.orderTime - b.orderTime;
  });

  return { correlationChains: chains, allParsedMessages: allMsgs };
}

export function searchChains(chains, query) {
  const q = query.trim().toLowerCase();
  return q ? chains.filter((c) => c.clOrdID.toLowerCase().includes(q) || c.symbol.toLowerCase().includes(q) || c.messages.some((m) => m.raw.toLowerCase().includes(q))) : chains;
}

export function traceReport(chain) {
  return [
    `Order ${chain.clOrdID}`, `Symbol: ${chain.symbol}`, `Round trip: ${chain.totalRtt === null ? 'unknown' : `${chain.totalRtt} ms`}`,
    `Status: ${chain.hasBottleneck ? 'Slow' : chain.isComplete ? 'Complete' : 'Incomplete'}`, '',
    ...chain.latencies.map((l) => `${l.fromHop} to ${l.toHop}: ${l.delay === null ? 'unknown' : `${l.delay} ms`}`), '',
    ...chain.messages.flatMap((m, i) => [`[${i + 1}] ${m.msgTypeName} (${m.sender} to ${m.target}), sequence ${m.parsed.tags['34'] || 'unknown'}, sent ${m.parsed.tags['52'] || 'unknown'}`, `    ${m.raw}`]), '',
  ].join('\n');
}
