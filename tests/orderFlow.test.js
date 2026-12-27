import { describe, expect, it } from 'vitest';
import { extractTimestamp, validateFIXMessage } from '@/lib/fixParser';
import { forOrderId, freeName, hasLinks, idSummary, linkedMessages, mergeByTime, mergeCopies } from '@/lib/orderFlow';

const file = (name, lines) => ({
  name,
  parsedLines: lines.map((content, i) => {
    const validation = validateFIXMessage(content, '|', { light: true });
    return { id: `${name}-${i}`, content, validation, clOrdID: validation.tags['11'] || '', msgType: validation.tags['35'], timestampObj: extractTimestamp(content, '|') };
  }),
});
const m = (type, from, to, seq, ms, rest) => `8=FIX.4.4|9=1|35=${type}|49=${from}|56=${to}|34=${seq}|52=20260105-09:30:00.${String(ms).padStart(3, '0')}|${rest}|10=000|`;

const order = m('D', 'DESK', 'BROKER', 5, 100, '11=C1|55=AAPL');
const ack = m('8', 'BROKER', 'DESK', 9, 130, '11=C1|37=O1|150=0|39=0');
const replace = m('G', 'DESK', 'BROKER', 6, 200, '11=C2|41=C1|37=O1');
const fill = m('8', 'BROKER', 'DESK', 10, 260, '11=C2|37=O1|150=F|39=2');
const other = m('D', 'DESK', 'BROKER', 7, 150, '11=X9|55=MSFT');
const beat = m('0', 'DESK', 'BROKER', 8, 160, '112=T');
const desk = file('desk.log', [order, other, beat, replace]);
const broker = file('broker.log', [order, ack, replace, fill]);

describe('orderFlow', () => {
  it('gathers one order from both files in time order and says where each message came from', () => {
    const found = linkedMessages([desk, broker], broker.parsedLines[3]);
    expect(found.map((x) => [x.msgType, x.files[0]])).toEqual([['D', 'desk.log'], ['D', 'broker.log'], ['8', 'broker.log'], ['G', 'desk.log'], ['G', 'broker.log'], ['8', 'broker.log']]);
  });
  it('shows a message that both sides recorded once, naming both files', () => {
    const merged = mergeCopies(linkedMessages([desk, broker], desk.parsedLines[0]));
    expect(merged.map((x) => [x.msgType, x.files.join('+')])).toEqual([['D', 'desk.log+broker.log'], ['8', 'broker.log'], ['G', 'desk.log+broker.log'], ['8', 'broker.log']]);
    expect(merged[0].ids).toEqual(['desk.log-0', 'broker.log-0']);
  });
  it('keeps a repeat inside one file, and messages without a sequence number', () => {
    const twice = file('a.log', [ack, ack]);
    expect(mergeCopies(linkedMessages([twice], twice.parsedLines[0]))).toHaveLength(2);
    const bare = '8=FIX.4.4|35=D|11=C1|10=0|';
    expect(mergeCopies(linkedMessages([file('a', [bare]), file('b', [bare])], file('a', [bare]).parsedLines[0]))).toHaveLength(2);
  });
  it('links nothing to a message without an order, allocation or indication', () => {
    expect(hasLinks(desk.parsedLines[2])).toBe(false);
    expect(linkedMessages([desk, broker], desk.parsedLines[2])).toEqual([]);
  });
  it('filters by broker order ID together with the requests behind it', () => {
    const found = linkedMessages([broker], broker.parsedLines[0]);
    expect(forOrderId(found, 'o1')).toHaveLength(4);
    expect(idSummary(found)).toMatchObject({ orderIds: ['O1'], clOrdIds: ['C1', 'C2'] });
  });
  it('merges whole files by time in either direction', () => {
    const times = (list) => list.map((x) => x.timestampObj.getTime());
    const up = mergeByTime([desk, broker]);
    expect(up).toHaveLength(8);
    expect(times(up)).toEqual([...times(up)].sort((a, b) => a - b));
    expect(times(mergeByTime([desk, broker], 'desc'))).toEqual([...times(up)].sort((a, b) => b - a));
  });
  it('gives a second file of the same name its own', () => {
    const taken = new Set(['a.log']);
    expect([freeName('a.log', taken), freeName('a.log', taken), freeName('b', taken)]).toEqual(['a (2).log', 'a (3).log', 'b']);
  });
});
