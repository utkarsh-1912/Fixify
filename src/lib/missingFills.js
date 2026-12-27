// Finds the fills of a FIX log that a blotter (a CSV or Excel export) does not have, and the other way round. No React here.
import { getTagName, getValueMeaning } from './fixParser';

// Standard CSV/TSV Parser with double-quote handling
export function parseCSV(text) {
  if (!text || !text.trim()) return { headers: [], rows: [], delimiter: ',' };

  // Detect delimiter: check tabs first (often pasted from Excel), then commas, then semicolons
  let delimiter = ',';
  const firstLine = text.split('\n')[0];
  if (firstLine.includes('\t')) {
    delimiter = '\t';
  } else if (firstLine.includes(';')) {
    delimiter = ';';
  }

  const lines = text.split(/\r?\n/).filter(line => line.trim() !== '');
  if (lines.length === 0) return { headers: [], rows: [], delimiter };

  const parseLine = (line) => {
    const result = [];
    let curVal = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === delimiter && !inQuotes) {
        result.push(curVal.trim());
        curVal = '';
      } else {
        curVal += char;
      }
    }
    result.push(curVal.trim());
    return result;
  };

  const headers = parseLine(lines[0]).map(h => h.replace(/^["']|["']$/g, '').trim());
  const rows = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseLine(lines[i]);
    if (values.length === 0 || (values.length === 1 && values[0] === '')) continue;

    const rowObj = {};
    headers.forEach((header, idx) => {
      const val = values[idx] !== undefined ? values[idx].replace(/^["']|["']$/g, '').trim() : '';
      rowObj[header] = val;
    });
    rows.push(rowObj);
  }

  return { headers, rows, delimiter };
}

// Robust FIX Timestamp parser to correctly parse UTC SendingTime (Tag 52) or TransactTime (Tag 60)
export function parseFixTimestamp(timeStr) {
  if (!timeStr) return null;
  const cleanStr = timeStr.trim();

  // Try to parse standard FIX format: YYYYMMDD-HH:MM:SS.sss or YYYYMMDD-HH:MM:SS
  const fixPattern = /^(\d{4})(\d{2})(\d{2})-(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?$/;
  const match = cleanStr.match(fixPattern);
  if (match) {
    const year = match[1];
    const month = match[2];
    const day = match[3];
    const hh = match[4];
    const mm = match[5];
    const ss = match[6];
    const ms = match[7] || '000';
    // Construct ISO string explicitly in UTC (appending 'Z')
    const iso = `${year}-${month}-${day}T${hh}:${mm}:${ss}.${ms.padEnd(3, '0').substring(0, 3)}Z`;
    const d = new Date(iso);
    if (!isNaN(d.getTime())) return d;
  }

  // Fallback to native parsing, but treat as UTC if it looks like ISO without offset
  const nativeParsed = new Date(cleanStr);
  if (!isNaN(nativeParsed.getTime())) {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(cleanStr) && !cleanStr.endsWith('Z') && !/[+-]\d{2}/.test(cleanStr)) {
      const utcParsed = new Date(cleanStr + 'Z');
      if (!isNaN(utcParsed.getTime())) return utcParsed;
    }
    return nativeParsed;
  }

  return null;
}

// Robust Blotter Timestamp parser supporting various formats (e.g. "19:12:00 +0530 05/06/26" or "Mon May 25 10:23:03 EDT 2026")
export function parseBlotterTimestamp(str, referenceDate) {
  if (!str) return null;
  const cleanStr = str.trim();

  // 1. Check format: HH:MM:SS +offset MM/DD/YY (or DD/MM/YY) e.g., "19:12:00 +0530 05/06/26"
  // Regexp matches e.g. "19:12:00 +0530 05/06/26" or "19:12:00.000 -0400 2026/05/25"
  const hhmmssWithOffsetPattern = /^(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?\s+([+-]\d{4})\s+(\d{2,4})[/-](\d{2,4})[/-](\d{2,4})$/;
  const match1 = cleanStr.match(hhmmssWithOffsetPattern);
  if (match1) {
    const hh = match1[1];
    const mm = match1[2];
    const ss = match1[3];
    const ms = match1[4] || '0';
    const offsetRaw = match1[5]; // e.g. "+0530" or "-0400"
    const valA = match1[6]; // could be year or month
    const valB = match1[7]; // could be day or month
    const valC = match1[8]; // could be year or day
    
    let year, month, day;
    if (valA.length === 4) {
      // YYYY-MM-DD
      year = valA;
      month = valB;
      day = valC;
    } else {
      // MM/DD/YY or DD/MM/YY
      const yearVal = valC.length === 2 ? `20${valC}` : valC;
      
      const monthA = parseInt(valA, 10);
      const dayA = parseInt(valB, 10);
      const monthB = parseInt(valB, 10);
      const dayB = parseInt(valA, 10);
      
      if (referenceDate) {
        // Disambiguate using reference month from FIX logs
        const refMonthLocal = referenceDate.getMonth() + 1;
        const refMonthUTC = referenceDate.getUTCMonth() + 1;
        const refYearLocal = referenceDate.getFullYear();
        const refYearUTC = referenceDate.getUTCFullYear();

        if ((monthB === refMonthLocal && String(refYearLocal) === yearVal) || (monthB === refMonthUTC && String(refYearUTC) === yearVal)) {
          year = yearVal;
          month = String(monthB);
          day = String(dayB);
        } else {
          year = yearVal;
          month = String(monthA);
          day = String(dayA);
        }
      } else {
        year = yearVal;
        month = String(monthA);
        day = String(dayA);
      }
    }
    
    // Format offset as "+HH:MM"
    const offsetSign = offsetRaw[0];
    const offsetHh = offsetRaw.substring(1, 3);
    const offsetMm = offsetRaw.substring(3, 5);
    const formattedOffset = `${offsetSign}${offsetHh}:${offsetMm}`;
    
    const isoString = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${hh}:${mm}:${ss}.${ms.padEnd(3, '0')}${formattedOffset}`;
    const parsed = new Date(isoString);
    if (!isNaN(parsed.getTime())) return parsed;
  }

  // 2. Map common timezone names (EDT, EST, etc.) to offsets
  const tzMap = {
    'EDT': '-04:00',
    'EST': '-05:00',
    'PDT': '-07:00',
    'PST': '-08:00',
    'CDT': '-05:00',
    'CST': '-06:00',
    'MDT': '-06:00',
    'MST': '-07:00',
    'GMT': '+00:00',
    'BST': '+01:00',
    'IST': '+05:30',
    'UTC': '+00:00'
  };

  let processedStr = cleanStr;
  let tzOffset = "";
  Object.entries(tzMap).forEach(([tz, offset]) => {
    const regex = new RegExp(`\\b${tz}\\b`, 'g');
    if (regex.test(processedStr)) {
      tzOffset = offset;
      processedStr = processedStr.replace(regex, ''); // remove it so native parser doesn't choke
    }
  });

  // Try parsing Mon May 25 10:23:03 EDT 2026 -> Mon May 25 10:23:03 2026 with EDT offset
  const words = processedStr.replace(/\s+/g, ' ').trim().split(' ');
  if (words.length >= 5) {
    const monthName = words[1];
    const day = words[2];
    const time = words[3];
    const year = words[4];
    
    if (monthName && day && time && year) {
      const reordered = `${monthName} ${day} ${year} ${time} ${tzOffset || 'GMT'}`;
      const reorderedParsed = new Date(reordered);
      if (!isNaN(reorderedParsed.getTime())) return reorderedParsed;
    }
  }

  // Try standard native parser last (as fallback)
  const nativeParsed = new Date(cleanStr);
  if (!isNaN(nativeParsed.getTime())) return nativeParsed;

  return null;
}


// Helper to format Date object cleanly as UTC YYYY-MM-DD HH:mm:ss.SSS
export function formatUTC(date) {
  if (!date || isNaN(date.getTime())) return '';
  const iso = date.toISOString(); // e.g. "2026-05-25T14:23:03.000Z"
  const datePart = iso.split('T')[0];
  const timePart = iso.split('T')[1].replace('Z', '');
  return `${datePart} ${timePart}`;
}

// Map standard missing fills data columns
export const TARGET_FIELDS = [
  { key: 'execId', label: 'Exec ID (Tag 17)', aliases: ['exec id', 'execid', 'execution id', 'id', 'tag 17', '17', 'exec_id'] },
  { key: 'qty', label: 'Last Qty (Tag 32)', aliases: ['qty', 'quantity', 'lastqty', 'last qty', 'shares', 'vol', 'volume', 'tag 32', '32', 'last_qty'] },
  { key: 'price', label: 'Last Px (Tag 31)', aliases: ['price', 'px', 'lastpx', 'last px', 'rate', 'price', 'tag 31', '31', 'last_px'] },
  { key: 'symbol', label: 'Symbol (Tag 55)', aliases: ['symbol', 'sym', 'ticker', 'security', 'tag 55', '55', 'sec'] },
  { key: 'timestamp', label: 'Timestamp (Tag 52/60)', aliases: ['timestamp', 'time', 'date', 'sendingtime', 'transacttime', 'created', 'tag 52', '52', 'tag 60', '60'] },
  { key: 'lastMkt', label: 'LastMkt (Tag 30)', aliases: ['lastmkt', 'market', 'exch', 'exchange', 'mkt', 'tag 30', '30', 'last_mkt'] },
  { key: 'logicNode', label: 'LogicNode', aliases: ['logicnode', 'node', 'server', 'engine', 'logic_node'] },
  { key: 'logicNodeTime', label: 'LogicNodeTime', aliases: ['logicnodetime', 'nodetime', 'servertime', 'logic_node_time'] },
];

const plainName = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Which blotter column holds what. A column named exactly like a field wins over one that only contains its name. */
export function detectColumns(headers) {
  const found = {};
  const take = (test) => TARGET_FIELDS.forEach((field) => {
    if (found[field.key]) return;
    const header = headers.find((h) => !Object.values(found).includes(h) && test(field, h));
    if (header) found[field.key] = header;
  });
  take((field, h) => plainName(h) === plainName(field.key));
  take((field, h) => field.aliases.some((alias) => plainName(alias) === plainName(h)));
  take((field, h) => field.aliases.some((alias) => h.toLowerCase().includes(alias)));
  return found;
}

/** The sessions of a log, as "A ↔ B" whichever side sent. */
export function findSessions(fixText) {
  if (!fixText.trim()) return [];
  const lines = fixText.split(/\r?\n/).filter(l => l.includes("8=FIX"));
  const sessionsMap = new Set();
  lines.forEach(line => {
    const startIdx = line.indexOf("8=FIX");
    if (startIdx === -1) return;
    const cleanMsg = line.substring(startIdx);
    let delimiterChar = '\x01';
    if (!cleanMsg.includes(delimiterChar) && cleanMsg.includes('|')) {
      delimiterChar = '|';
    } else if (!cleanMsg.includes(delimiterChar) && cleanMsg.includes('^A')) {
      delimiterChar = '^A';
    }
    
    const parts = cleanMsg.split(delimiterChar);
    let sender = '';
    let target = '';
    for (const part of parts) {
      if (part.startsWith('49=')) sender = part.substring(3).trim();
      if (part.startsWith('56=')) target = part.substring(3).trim();
      if (sender && target) break;
    }
    if (sender && target) {
      // Group bidirectionally by sorting sender and target alphabetically
      const sessionKey = [sender, target].sort().join(' ↔ ');
      sessionsMap.add(sessionKey);
    }
  });
  return Array.from(sessionsMap);
}

/** Pairs every fill of the log with a blotter row. Results are matched, missing (from the blotter) or unmapped (not in the log). */
export function reconcile({ fixText, rows, mappings, sessions, orderFilter, execTypes, ordStatuses, matchType, fuzzy, tolerance }) {
  // 1. Parse FIX messages to find Fills
  const fixLines = fixText.split(/\r?\n/).filter(l => l.includes("8=FIX"));
  const parsedFills = [];

  fixLines.forEach((line, lineIdx) => {
    // Clean prefix (e.g. timestamps or headers in raw logs)
    const startIdx = line.indexOf("8=FIX");
    if (startIdx === -1) return;
    const cleanMsg = line.substring(startIdx);
    
    // Split by SOH or |
    let delimiterChar = '\x01';
    if (!cleanMsg.includes(delimiterChar) && cleanMsg.includes('|')) {
      delimiterChar = '|';
    } else if (!cleanMsg.includes(delimiterChar) && cleanMsg.includes('^A')) {
      delimiterChar = '^A';
    }
    
    const parts = cleanMsg.split(delimiterChar);
    const tags = {};
    const tagList = [];
    parts.forEach(part => {
      const eqIdx = part.indexOf('=');
      if (eqIdx === -1) return;
      const tag = part.substring(0, eqIdx).trim();
      const val = part.substring(eqIdx + 1).trim();
      if (tag) {
        tags[tag] = val;
        tagList.push({ tag, val, name: getTagName(tag) || `Tag_${tag}`, meaning: getValueMeaning(tag, val) || val });
      }
    });

    const msgType = tags['35'];
    const execType = tags['150'];
    const ordStatus = tags['39'];
    const lastQty = tags['32'];
    const lastPx = tags['31'];

    // Session Filter Check
    const sender = tags['49'] || '';
    const target = tags['56'] || '';
    const sessionKey = [sender, target].sort().join(' ↔ ');
    if (sessions.length > 0 && !sessions.includes(sessionKey)) {
      return;
    }

    // Order ID Filter Check
    const orderId = tags['37'] || '';
    const clOrdId = tags['11'] || '';
    if (orderFilter.trim()) {
      const filterIds = orderFilter.split(',').map(id => id.trim().toLowerCase()).filter(Boolean);
      if (filterIds.length > 0) {
        const matchOrder = filterIds.some(id => 
          orderId.toLowerCase().includes(id) || 
          clOrdId.toLowerCase().includes(id)
        );
        if (!matchOrder) return;
      }
    }

    // Determine if ExecutionReport is a fill based on configuration
    const isExecReport = msgType === '8';
    if (!isExecReport) return;

    const matchExecType = execType && execTypes[execType];
    const matchOrdStatus = ordStatus && ordStatuses[ordStatus];
    
    // Fallback: if no criteria checks are enabled, default to LastQty > 0
    const noCriteriaEnabled = Object.values(execTypes).every(v => !v) && Object.values(ordStatuses).every(v => !v);
    const isFill = matchExecType || matchOrdStatus || (noCriteriaEnabled && lastQty && parseFloat(lastQty) > 0);

    if (isFill) {
      const execId = tags['17'] || '';
      const symbol = tags['55'] || '';
      const qty = lastQty ? parseFloat(lastQty) : 0;
      const price = lastPx ? parseFloat(lastPx) : 0;
      const lastMkt = tags['30'] || '';
      
      // Parse FIX Timestamp using robust parseFixTimestamp
      const timeStr = tags['52'] || tags['60'] || '';
      const timestamp = parseFixTimestamp(timeStr);

      parsedFills.push({
        id: `fix-fill-${lineIdx}`,
        lineIndex: lineIdx + 1,
        rawMessage: cleanMsg,
        tags,
        tagList,
        execId,
        orderId,
        clOrdId,
        symbol,
        qty,
        price,
        lastMkt,
        timestamp,
        timeStr
      });
    }
  });

  // 2. Perform Match
  const results = [];
  const matchedBlotterIndices = new Set();

  // Map helpers to retrieve values from CSV rows
  const getBlotterValue = (row, key) => {
    const header = mappings[key];
    return header ? row[header] : undefined;
  };

  // Find reference date from FIX fills
  let fixReferenceDate = null;
  for (const fixFill of parsedFills) {
    if (fixFill.timestamp && !isNaN(fixFill.timestamp.getTime())) {
      fixReferenceDate = fixFill.timestamp;
      break;
    }
  }

  // Pre-parse blotter row timestamps and logic node times using the FIX reference date
  const blotterParsedRows = rows.map(row => {
    const timeStr = getBlotterValue(row, 'timestamp');
    const nodeTimeStr = getBlotterValue(row, 'logicNodeTime');
    const timestampObj = timeStr ? parseBlotterTimestamp(timeStr, fixReferenceDate) : null;
    const logicNodeTimeObj = nodeTimeStr ? parseBlotterTimestamp(nodeTimeStr, fixReferenceDate) : null;
    return {
      row,
      timestampObj,
      logicNodeTimeObj
    };
  });

  parsedFills.forEach(fixFill => {
    let bestMatchIdx = -1;
    let matchReason = "";

    // A. Match by Exec ID
    const fixExecId = fixFill.execId.trim().toLowerCase();
    if (matchType !== "disabled" && fixExecId && mappings.execId) {
      bestMatchIdx = blotterParsedRows.findIndex((pRow, idx) => {
        if (matchedBlotterIndices.has(idx)) return false;
        const blotterExecId = String(getBlotterValue(pRow.row, 'execId') || '').trim().toLowerCase();
        if (!blotterExecId) return false;
        
        if (matchType === 'exact') {
          return blotterExecId === fixExecId;
        } else { // partial
          return blotterExecId === fixExecId || blotterExecId.includes(fixExecId) || fixExecId.includes(blotterExecId);
        }
      });
      if (bestMatchIdx !== -1) {
        matchReason = matchType === 'exact' ? "Same execution ID" : "One execution ID contains the other";
      }
    }

    // B. Fallback Fuzzy Match (Symbol + Price + Qty + Timestamp)
    if (fuzzy && bestMatchIdx === -1) {
      bestMatchIdx = blotterParsedRows.findIndex((pRow, idx) => {
        if (matchedBlotterIndices.has(idx)) return false;
        const row = pRow.row;
        
        // Verify Ticker (if mapped)
        if (mappings.symbol) {
          const blotterSym = String(getBlotterValue(row, 'symbol') || '').trim().toLowerCase();
          if (blotterSym !== fixFill.symbol.trim().toLowerCase()) return false;
        }

        // Verify Quantity (if mapped)
        if (mappings.qty) {
          const blotterQty = parseFloat(getBlotterValue(row, 'qty') || '0');
          if (Math.abs(blotterQty - fixFill.qty) > 0.001) return false;
        }

        // Verify Price (if mapped)
        if (mappings.price) {
          const blotterPx = parseFloat(getBlotterValue(row, 'price') || '0');
          if (Math.abs(blotterPx - fixFill.price) > 0.0001) return false;
        }

        // Verify Timestamp if mapped and tolerance is set
        if (mappings.timestamp && fixFill.timestamp instanceof Date && !isNaN(fixFill.timestamp.getTime())) {
          const blotterTime = pRow.timestampObj;
          if (blotterTime && !isNaN(blotterTime.getTime())) {
            const diffSec = Math.abs(blotterTime.getTime() - fixFill.timestamp.getTime()) / 1000;
            if (tolerance !== -1 && diffSec > tolerance) return false;
          } else {
            return false; // If time is mapped but can't be parsed, fail the check
          }
        }

        return true;
      });

      if (bestMatchIdx !== -1) {
        matchReason = "Same symbol, quantity, price and time";
      }
    }

    // Save match result
    if (bestMatchIdx !== -1) {
      matchedBlotterIndices.add(bestMatchIdx);
      const pMatched = blotterParsedRows[bestMatchIdx];
      const matchedRow = pMatched.row;
      results.push({
        type: "matched",
        fix: fixFill,
        blotter: {
          row: matchedRow,
          execId: getBlotterValue(matchedRow, 'execId') || '',
          qty: parseFloat(getBlotterValue(matchedRow, 'qty') || '0'),
          price: parseFloat(getBlotterValue(matchedRow, 'price') || '0'),
          symbol: getBlotterValue(matchedRow, 'symbol') || '',
          timestamp: getBlotterValue(matchedRow, 'timestamp') || '',
          timestampObj: pMatched.timestampObj,
          lastMkt: getBlotterValue(matchedRow, 'lastMkt') || '',
          logicNode: getBlotterValue(matchedRow, 'logicNode') || '',
          logicNodeTime: getBlotterValue(matchedRow, 'logicNodeTime') || '',
          logicNodeTimeObj: pMatched.logicNodeTimeObj,
        },
        matchReason
      });
    } else {
      results.push({
        type: "missing",
        fix: fixFill,
        blotter: null,
        matchReason: "Not in the blotter"
      });
    }
  });

  // 3. Add Unmapped Blotter Fills
  blotterParsedRows.forEach((pRow, idx) => {
    if (!matchedBlotterIndices.has(idx)) {
      const row = pRow.row;
      results.push({
        type: "unmapped",
        fix: null,
        blotter: {
          row,
          execId: getBlotterValue(row, 'execId') || '',
          qty: parseFloat(getBlotterValue(row, 'qty') || '0'),
          price: parseFloat(getBlotterValue(row, 'price') || '0'),
          symbol: getBlotterValue(row, 'symbol') || '',
          timestamp: getBlotterValue(row, 'timestamp') || '',
          timestampObj: pRow.timestampObj,
          lastMkt: getBlotterValue(row, 'lastMkt') || '',
          logicNode: getBlotterValue(row, 'logicNode') || '',
          logicNodeTime: getBlotterValue(row, 'logicNodeTime') || '',
          logicNodeTimeObj: pRow.logicNodeTimeObj,
        },
        matchReason: "Not in the FIX log"
      });
    }
  });
  return { fills: parsedFills.length, results };
}

const cell = (value) => (/[",\n]/.test(String(value ?? '')) ? `"${String(value).replace(/"/g, '""')}"` : String(value ?? ''));
const when = (item) => item.fix?.timestamp?.toISOString() ?? item.fix?.timeStr ?? '';
const COLUMNS = {
  missing: [['FIX Line', (r) => r.fix.lineIndex], ['ExecID', (r) => r.fix.execId], ['OrderID', (r) => r.fix.orderId], ['ClOrdID', (r) => r.fix.clOrdId], ['Symbol', (r) => r.fix.symbol], ['Qty', (r) => r.fix.qty], ['Price', (r) => r.fix.price], ['LastMkt', (r) => r.fix.lastMkt], ['Timestamp', when]],
  unmapped: [['ExecID', (r) => r.blotter.execId], ['Symbol', (r) => r.blotter.symbol], ['Qty', (r) => r.blotter.qty], ['Price', (r) => r.blotter.price], ['Timestamp', (r) => r.blotter.timestamp], ['LogicNode', (r) => r.blotter.logicNode], ['LogicNodeTime', (r) => r.blotter.logicNodeTime]],
  matched: [['ExecID', (r) => r.fix.execId], ['Symbol', (r) => r.fix.symbol], ['Qty (FIX)', (r) => r.fix.qty], ['Qty (Blotter)', (r) => r.blotter.qty], ['Price (FIX)', (r) => r.fix.price], ['Price (Blotter)', (r) => r.blotter.price], ['Timestamp (FIX)', when], ['Timestamp (Blotter)', (r) => r.blotter.timestamp], ['LogicNode', (r) => r.blotter.logicNode], ['Match Reason', (r) => r.matchReason]],
  all: [['Type', (r) => r.type], ['ExecID', (r) => r.fix?.execId || r.blotter?.execId], ['Symbol', (r) => r.fix?.symbol || r.blotter?.symbol], ['Qty', (r) => r.fix?.qty || r.blotter?.qty], ['Price', (r) => r.fix?.price || r.blotter?.price], ['Timestamp', (r) => when(r) || r.blotter?.timestampObj?.toISOString() || r.blotter?.timestamp], ['Match Details', (r) => r.matchReason]],
};
export const resultsCsv = (view, results) => [COLUMNS[view].map(([name]) => name).join(','), ...results.map((r) => COLUMNS[view].map(([, get]) => cell(get(r))).join(','))].join('\n');
