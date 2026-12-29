import { describe, expect, it } from 'vitest';
import { compareMessages, groupByTag, isIdentical } from '@/lib/compareEngine';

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

  it('keeps every value of a long group, so a late difference is not lost', () => {
    const long = (last) => `8=FIX.4.4|35=8|${Array.from({ length: 52 }, (_, i) => `448=${i === 50 ? last : `P${i}`}|`).join('')}10=000|`;
    const row = groupByTag(compareMessages(long('X'), long('Y'))[0].tagDiff.full).find((r) => r.tag === '448');
    expect(row.val1).not.toBe(row.val2);
    expect(row.val1).not.toContain('more');
    expect(row.values).toHaveLength(52);
    expect(row.values.filter((v) => v.val1 !== v.val2)).toMatchObject([{ occurrence: 50, val1: 'X', val2: 'Y' }]);
  });
});
