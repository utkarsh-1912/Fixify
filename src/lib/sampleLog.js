import { buildFixMessage, SOH } from './fixWire';

const AT = '20260716-12:00:0';
const message = (type, seq, from, to, time, fields) =>
  buildFixMessage([[35, type], [49, from], [56, to], [34, seq], [52, AT + time], ...fields].map(([tag, val]) => ({ tag, val }))).message;
const order = [[11, 'SAMPLE-1'], [55, 'MSFT'], [54, 1], [38, 500], [44, '182.25']];

/** A short, valid session: logon, one order, its acknowledgement and its fill. */
export const SAMPLE_LOG = [
  message('A', 1, 'CLIENT', 'BROKER', '0.000', [[98, 0], [108, 30]]),
  message('A', 1, 'BROKER', 'CLIENT', '0.012', [[98, 0], [108, 30]]),
  message('D', 2, 'CLIENT', 'BROKER', '1.000', [...order, [40, 2], [60, `${AT}1.000`]]),
  message('8', 2, 'BROKER', 'CLIENT', '1.008', [[37, 'X1'], [17, 'E1'], [150, 0], [39, 0], ...order, [14, 0], [151, 500], [6, 0], [60, `${AT}1.007`]]),
  message('8', 3, 'BROKER', 'CLIENT', '1.250', [[37, 'X1'], [17, 'E2'], [150, 'F'], [39, 2], ...order, [32, 500], [31, '182.25'], [14, 500], [151, 0], [6, '182.25'], [60, `${AT}1.249`]]),
].join('\n').replaceAll(SOH, '|');
