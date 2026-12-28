import { getTagValue, getValueMeaning } from './fixParser';
import { cell } from './sessionBook';

/** The columns a message list shows, for one line. */
export function messageColumns(line, delimiter) {
  const tag = (n) => getTagValue(line.content, n, delimiter) || '';
  const type = tag('35');
  const status = type === '8' ? tag('39') : '';
  return {
    type, status, time: tag('90052') || tag('52'), name: type ? getValueMeaning('35', type) : 'Not a FIX message',
    statusName: status && getValueMeaning('39', status), from: tag('49'), to: tag('56'), order: tag('11') || tag('37'),
  };
}

/** Messages as a table. `fileOf` names the file of a line when there are several. */
export function messagesCsv(lines, delimiter, fileOf) {
  const rows = [['No.', ...(fileOf ? ['File'] : []), 'Time', 'Message', 'Status', 'From', 'To', 'Order', 'Check', 'Raw message']];
  lines.forEach((line, i) => {
    const m = messageColumns(line, delimiter);
    rows.push([i + 1, ...(fileOf ? [fileOf(line)] : []), m.time, m.name, m.statusName, m.from, m.to, m.order, line.validation && !line.validation.isValid ? 'Has errors' : 'OK', line.content]);
  });
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}
