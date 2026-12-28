import { getTagValue, getValueMeaning } from './fixParser';
import { cell } from './sessionBook';

// What identifies a message: its order, or else the first of these it carries. [tag, what it is, the field]
const REFERENCES = [
  ['11', '', 'ClOrdID'], ['37', 'Broker', 'OrderID'], ['41', 'Original', 'OrigClOrdID'], ['23', 'IOI', 'IOIID'], ['26', 'IOI', 'IOIRefID'],
  ['117', 'Quote', 'QuoteID'], ['131', 'Quote request', 'QuoteReqID'], ['70', 'Allocation', 'AllocID'], ['571', 'Trade', 'TradeReportID'], ['568', 'Trade request', 'TradeRequestID'],
  ['262', 'Market data', 'MDReqID'], ['320', 'Security', 'SecurityReqID'], ['324', 'Status', 'SecurityStatusReqID'], ['335', 'Session', 'TradSesReqID'], ['710', 'Positions', 'PosReqID'], ['721', 'Position', 'PosMaintRptID'],
  ['66', 'List', 'ListID'], ['17', 'Execution', 'ExecID'], ['2', 'Advert', 'AdvId'], ['375', 'Contra', 'ContraBroker'], ['337', 'Contra', 'ContraTrader'],
  ['379', 'Refers to', 'BusinessRejectRefID'], ['45', 'Refers to no.', 'RefSeqNum'], ['112', 'Test', 'TestReqID'],
];

/** { id, kind, field } of a message; `kind` is empty for its own order ID. */
export function referenceOf(tag) {
  for (const [number, kind, name] of REFERENCES) {
    const id = tag(number);
    if (id) return { id, kind, field: `${name} (${number})` };
  }
  return { id: '', kind: '', field: '' };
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
