// Example input for the comparator: an order sent twice with small differences, and a log before and after a change.

import { buildFixMessage } from './fixWire';
import { sampleSessionLog } from './sessionBook';

const order = (text) => buildFixMessage(text.split('|').map((f) => ({ tag: f.slice(0, f.indexOf('=')), val: f.slice(f.indexOf('=') + 1) })), { beginString: 'FIX.4.2' }).message.replaceAll('\x01', '|');

export const SAMPLE_MESSAGES = [
  order('35=D|49=DESK|56=BROKER|34=12|52=20260615-09:30:00.000|11=ORDER_001|21=1|55=AAPL|54=1|38=100|40=2|44=190.50|59=0|60=20260615-09:30:00.000'),
  order('35=D|49=DESK|56=BROKER|34=13|52=20260615-09:31:10.250|11=ORDER_002|21=1|55=AAPL|54=2|38=250|40=2|44=190.75|59=0|18=G|60=20260615-09:31:10.250'),
];

const before = sampleSessionLog();
export const SAMPLE_FILES = [
  { name: 'before.log', text: before },
  { name: 'after.log', text: before.replace('31=190.4|', '31=190.6|').split('\n').filter((line) => !line.includes('|58=Too late to cancel|')).join('\n') },
];
