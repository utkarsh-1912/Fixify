import { describe, expect, it } from 'vitest';
import { alignValues, compareMessages, groupByTag, isIdentical } from '@/lib/compareEngine';

const fields = (pair) => Object.fromEntries(pair.tagDiff.full.map((d) => [d.key, d.status]));

describe('compareMessages', () => {
  const a = '8=FIX.4.4|35=D|11=A|54=1|453=2|448=P1|448=P2|10=000|';
  const b = '8=FIX.4.4|35=D|11=A|54=2|453=2|448=P1|448=P3|58=x|10=000|';

  it('marks differing, missing and matching fields, group members one by one', () => {
    const [pair] = compareMessages(a, b);
    expect(fields(pair)).toEqual({ '8#0': 'match', '35#0': 'match', '11#0': 'match', '54#0': 'mismatch', '58#0': 'missingIn1', '448#0': 'match', '448#1': 'mismatch', '453#0': 'match', '10#0': 'match' });
    expect(isIdentical(pair)).toBe(false);
    expect(pair.tagDiff.full.find((d) => d.tag === '54')).toMatchObject({ tagName: 'Side', val1: '1', val2: '2' });
  });

  it('ignores values when only tag presence is compared', () => {
    const [pair] = compareMessages(a, b, { type: 'tags' });
    expect(pair.tagDiff.mismatch).toEqual([]);
    expect(pair.tagDiff.missingIn1).toEqual(['58']);
  });

  it('pairs an extra line with an empty message', () => {
    const pairs = compareMessages(`${a}\n${a}`, a);
    expect(isIdentical(pairs[0])).toBe(true);
    expect(pairs[1]).toMatchObject({ msgType2: 'Empty', tagCount2: 0 });
  });

  it('joins repeating values into one row per tag', () => {
    const row = groupByTag(compareMessages(a, b)[0].tagDiff.full).find((r) => r.tag === '448');
    expect(row).toMatchObject({ occurrences: 2, status: 'mismatch', val1: 'P1, P2', val2: 'P1, P3' });
  });

  const rowsOf = (x, y, options) => Object.fromEntries(groupByTag(compareMessages(x, y, options)[0].tagDiff.full).map((r) => [r.tag, r]));
  const group = (...ids) => `8=FIX.4.4|35=8|55=IBM|${ids.map(([id, role]) => `448=${id}|452=${role}|`).join('')}10=000|`;

  it('does not call the same values different when a group was added before them', () => {
    const rows = rowsOf(group(['A', 1], ['B', 3], ['C', 4]), group(['Z', 9], ['A', 1], ['B', 3], ['C', 4]));
    expect(rows[448].values.map((v) => [v.val1, v.val2, v.status])).toEqual([[null, 'Z', 'missingIn1'], ['A', 'A', 'match'], ['B', 'B', 'match'], ['C', 'C', 'match']]);
    expect(rows[448]).toMatchObject({ status: 'missingIn1', val1: 'A, B, C', val2: 'Z, A, B, C' });
  });

  it('tells another order from other values', () => {
    const pair = compareMessages(group(['A', 1], ['B', 3]), group(['B', 3], ['A', 1]))[0];
    const [row] = groupByTag(pair.tagDiff.full).filter((r) => r.tag === '448');
    expect(row).toMatchObject({ status: 'moved', val1: 'A, B', val2: 'B, A' });
    expect(row.values.every((v) => v.val1 === v.val2)).toBe(true);
    expect(isIdentical(pair)).toBe(false); // roles may belong to other parties now, so it is still shown
  });

  it('ignores spaces around a value, unseen characters and another delimiter', () => {
    const plain = group(['A', 1]);
    for (const other of [plain.replace('IBM', 'IBM '), plain.replace('IBM', 'IBM\u200b'), plain.replace('IBM', '\u00a0IBM'), plain.replaceAll('|', ' | '), plain.replaceAll('|', '^A'), plain.replaceAll('|', '\x01')]) {
      expect(isIdentical(compareMessages(plain, other)[0])).toBe(true);
    }
    expect(rowsOf(plain, plain.replace('IBM', 'I BM'))[55].status).toBe('mismatch');
    expect(rowsOf(plain, plain.replace('IBM', 'ibm'))[55].status).toBe('mismatch');
  });

  it('uses every value exactly once, whatever the two lists are', () => {
    let seed = 7;
    const next = (n) => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 400; round++) {
      const [x, y] = [0, 1].map(() => Array.from({ length: next(9) }, () => 'ABCD'[next(4)]));
      const out = alignValues(x, y);
      const places = (k) => out.map((o) => o[k]).filter((v) => v !== null).sort((p, q) => p - q);
      expect(places('pos1')).toEqual(x.map((_, i) => i));
      expect(places('pos2')).toEqual(y.map((_, i) => i));
      for (const o of out) expect(o.status === 'match' || o.status === 'moved').toBe(x[o.pos1] !== undefined && x[o.pos1] === y[o.pos2]);
    }
  });

  it('keeps every value of a long group, so a late difference is not lost', () => {
    const long = (last) => `8=FIX.4.4|35=8|${Array.from({ length: 52 }, (_, i) => `448=${i === 50 ? last : `P${i}`}|`).join('')}10=000|`;
    const row = groupByTag(compareMessages(long('X'), long('Y'))[0].tagDiff.full).find((r) => r.tag === '448');
    expect(row.val1).not.toBe(row.val2);
    expect(row.val1).not.toContain('more');
    expect(row.values).toHaveLength(52);
    expect(row.values.filter((v) => v.val1 !== v.val2)).toMatchObject([{ occurrence: 50, val1: 'X', val2: 'Y' }]);
  });
});
