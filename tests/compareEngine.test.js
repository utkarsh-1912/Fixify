import { describe, expect, it } from 'vitest';
import { compareMessages, correlateLogs, groupByTag, isIdentical } from '@/lib/compareEngine';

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
});

describe('correlateLogs', () => {
  it('matches repeated ids in order and lists the rest', () => {
    const line = (id, n) => `8=FIX.4.4|35=D|34=${n}|11=${id}|10=000|`;
    const r = correlateLogs([line('A', 1), line('A', 2), line('B', 3)].join('\n'), [line('A', 8), line('C', 9)].join('\n'));
    expect(r.matches.map(({ msg1, msg2 }) => [msg1.lineNumber, msg2.lineNumber])).toEqual([[1, 1]]);
    expect(r.unmatched1.map((m) => m.lineNumber)).toEqual([2, 3]);
    expect(r.unmatched2.map((m) => m.lineNumber)).toEqual([2]);
  });
});
