import { getTagValue, getValueMeaning } from './fixParser';
import { cell } from './sessionBook';

// What identifies a message: its order, or else the first of these it carries. [tag, what the list calls it, the field]
const REFERENCES = [
  ['11', 'Order ID', 'ClOrdID'], ['37', 'Order ID', 'OrderID'], ['41', 'Order ID', 'OrigClOrdID'], ['23', 'IOI ID', 'IOIID'], ['26', 'IOI ID', 'IOIRefID'],
  ['117', 'Quote ID', 'QuoteID'], ['131', 'Quote request ID', 'QuoteReqID'], ['70', 'Allocation ID', 'AllocID'], ['571', 'Trade report ID', 'TradeReportID'], ['568', 'Trade request ID', 'TradeRequestID'],
  ['262', 'Market data ID', 'MDReqID'], ['320', 'Security request ID', 'SecurityReqID'], ['324', 'Status request ID', 'SecurityStatusReqID'], ['335', 'Session request ID', 'TradSesReqID'], ['710', 'Position ID', 'PosReqID'], ['721', 'Position ID', 'PosMaintRptID'],
  ['66', 'List ID', 'ListID'], ['17', 'Execution ID', 'ExecID'], ['2', 'Advert ID', 'AdvId'], ['375', 'Contra ID', 'ContraBroker'], ['337', 'Contra ID', 'ContraTrader'],
  ['379', 'Reference ID', 'BusinessRejectRefID'], ['45', 'Reference no.', 'RefSeqNum'], ['112', 'Test ID', 'TestReqID'],
];

/** { id, kind, field } of a message; `kind` is what the column is called for it. */
export function referenceOf(tag) {
  for (const [number, kind, name] of REFERENCES) {
    const id = tag(number);
    if (id) return { id, kind, field: `${name} (${number})` };
  }
  return { id: '', kind: '', field: '' };
}

/** What to call the ID column for these lines: "Order ID", or every kind there is, the most frequent first. */
export function referenceTitle(lines, delimiter) {
  const counts = new Map();
  for (const line of lines) {
    const { kind } = referenceOf((n) => getTagValue(line.content, n, delimiter) || '');
    if (kind) counts.set(kind, (counts.get(kind) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([kind]) => kind).join(' / ') || 'ID';
}

/** The columns a message list shows, for one line. */
export function messageColumns(line, delimiter) {
  const tag = (n) => getTagValue(line.content, n, delimiter) || '';
  const type = tag('35');
  const status = type === '8' ? tag('39') : '';
  return {
    type, status, time: tag('90052') || tag('52'), name: type ? getValueMeaning('35', type) : 'Not a FIX message',
    statusName: status && getValueMeaning('39', status), from: tag('49'), to: tag('56'), reference: referenceOf(tag),
  };
}

/** Messages as a table. `fileOf` names the file of a line when there are several. */
export function messagesCsv(lines, delimiter, fileOf) {
  const rows = [['No.', ...(fileOf ? ['File'] : []), 'Time', 'Message', 'Status', 'From', 'To', 'ID', 'ID field', 'Check', 'Raw message']];
  lines.forEach((line, i) => {
    const m = messageColumns(line, delimiter);
    rows.push([i + 1, ...(fileOf ? [fileOf(line)] : []), m.time, m.name, m.statusName, m.from, m.to, m.reference.id, m.reference.field, line.validation && !line.validation.isValid ? 'Has errors' : 'OK', line.content]);
  });
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}
