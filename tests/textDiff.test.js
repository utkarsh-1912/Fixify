import { describe, expect, it } from 'vitest';
import { diffLines, diffWords, matchSequences } from '@/lib/textDiff';

const rows = (r) => r.blocks.flatMap((b) => (b.same ? Array.from({ length: b.count }, (_, k) => ({ type: 'same', a: b.a + k, b: b.b + k })) : b.rows));

let seed = 11;
const random = (n) => (seed = (seed * 48271) % 2147483647) % n;

describe('diffLines', () => {
  it('puts edited lines side by side and keeps unrelated ones apart', () => {
    const r = diffLines('HeartBtInt=30\nResetOnLogon=Y\nSocketPort=9876\nend', 'HeartBtInt=60\nResetOnLogon=Y\nLogLevel=DEBUG\nend');
    expect(rows(r).map((x) => x.type)).toEqual(['changed', 'same', 'removed', 'added', 'same']);
    expect(r.counts).toEqual({ changed: 1, removed: 1, added: 1 });
  });

  it('can ignore spaces and case, and reports line endings separately', () => {
    expect(diffLines('a  b\n', 'a b\n').counts.changed).toBe(1);
    expect(diffLines('a  B\n', 'a b\n', { ignoreSpace: true, ignoreCase: true }).blocks).toHaveLength(1);
    const crlf = diffLines('a\r\nb\r\n', 'a\nb');
    expect(crlf.blocks).toEqual([{ same: true, a: 0, b: 0, count: 2 }]);
    expect(crlf.lineEndingsDiffer).toBe(true);
    expect(diffLines('', '').blocks).toEqual([]);
  });

  it('accounts for every line exactly once and only calls equal lines equal', () => {
    for (let run = 0; run < 400; run++) {
      const make = () => Array.from({ length: random(30) }, () => `w${random(6)} x${random(3)}`);
      const [l1, l2] = [make(), make()];
      const all = rows(diffLines(l1.join('\n'), l2.join('\n')));
      expect(all.filter((r) => r.a !== null).map((r) => r.a)).toEqual(l1.map((_, i) => i));
      expect(all.filter((r) => r.b !== null).map((r) => r.b)).toEqual(l2.map((_, i) => i));
      for (const r of all) if (r.a !== null && r.b !== null) expect(l1[r.a] === l2[r.b]).toBe(r.type === 'same');
    }
  });

  it('finds the few edits in a very large file', () => {
    const lines = Array.from({ length: 200_000 }, (_, i) => `line ${i % 5000} of ${i}`);
    const edited = [...lines];
    edited[100] = 'line 100 of X';
    edited.splice(150_000, 1);
    expect(diffLines(lines.join('\n'), edited.join('\n')).counts).toEqual({ changed: 1, removed: 1, added: 0 });
  });
});

it('matchSequences finds the longest match when nothing is unique', () => {
  const lcs = (a, b) => {
    const t = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    a.forEach((x, i) => b.forEach((y, j) => { t[i + 1][j + 1] = x === y ? t[i][j] + 1 : Math.max(t[i][j + 1], t[i + 1][j]); }));
    return t[a.length][b.length];
  };
  for (let run = 0; run < 300; run++) {
    const twice = () => Array.from({ length: 4 + random(12) }, () => random(3)).flatMap((x) => [x, (x + 1) % 3, x]);
    const [a, b] = [twice(), twice()];
    const match = [...matchSequences(a, b)];
    const used = match.filter((j) => j >= 0);
    expect(used).toEqual([...used].sort((x, y) => x - y));
    match.forEach((j, i) => j >= 0 && expect(a[i]).toBe(b[j]));
    if (new Set(a).size === 3 && new Set(b).size === 3) expect(used.length).toBe(lcs(a, b));
  }
});

it('diffWords marks only what changed', () => {
  const [one, two] = diffWords('port = 9876;', 'port = 9877;');
  expect(one).toEqual([{ text: 'port = ', changed: false }, { text: '9876', changed: true }, { text: ';', changed: false }]);
  expect(two[1]).toEqual({ text: '9877', changed: true });
});
