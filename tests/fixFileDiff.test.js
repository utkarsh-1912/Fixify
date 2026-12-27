import { describe, expect, it } from 'vitest';
import { compareFixFiles, differencesCsv, looksLikeFix, parseFixFile, suggestMode } from '@/lib/fixFileDiff';

const flow = (i) => [
  { 35: 'D', 34: i * 2 + 1, 49: 'BUY', 56: 'BRK', 52: `20260101-10:00:0${i}.100`, 11: `C${i}`, 55: `SYM${i}`, 54: 1, 38: 100, 44: 10 },
  { 35: 8, 34: i * 2 + 1, 49: 'BRK', 56: 'BUY', 52: `20260101-10:00:0${i}.120`, 11: `C${i}`, 37: `O${i}`, 17: `E${i}a`, 150: 0, 39: 0 },
  { 35: 8, 34: i * 2 + 2, 49: 'BRK', 56: 'BUY', 52: `20260101-10:00:0${i}.150`, 11: `C${i}`, 37: `O${i}`, 17: `E${i}b`, 150: 'F', 39: 2, 32: 100, 31: 10 },
  { 35: 0, 34: i * 2 + 2, 49: 'BUY', 56: 'BRK', 52: `20260101-10:00:0${i}.900` },
];
const file = (change = (t) => t, sep = '|') =>
  parseFixFile([0, 1, 2, 3, 4].flatMap(flow).map(change).filter(Boolean).map((t) => ['8=FIX.4.4', ...Object.entries(t).map((e) => e.join('=')), '10=000'].join(sep) + sep).join('\n'));
const rerun = (t) => ({ ...t, 52: t[52].replace('20260101', '20260202'), 34: t[34] + 7, ...(t[11] && { 11: `R${t[11]}` }), ...(t[37] && { 37: `N${t[37]}`, 17: `N${t[17]}` }) });
const compare = (f1, f2, mode = suggestMode(f1, f2)) => ({ mode, ...compareFixFiles(f1, f2, mode) });
const differing = (r) => r.groups.filter((g) => g.different);

describe('compareFixFiles', () => {
  it('finds no difference between identical files, whatever their separators', () => {
    const r = compare(file(), file(undefined, '\x01'));
    expect(r.mode).toBe('session');
    expect(r.totals).toEqual({ same: 20, changed: 0, only1: 0, only2: 0 });
  });

  it('names the order and field that changed', () => {
    const r = compare(file(), file((t) => (t[17] === 'E2b' ? { ...t, 31: 11 } : t)));
    expect(differing(r).map((g) => g.id)).toEqual(['C2']);
    expect(differing(r)[0].items.find((i) => i.status === 'changed').fields).toEqual([{ tag: '31', val1: '10', val2: '11' }]);
  });

  it('lists exactly the messages that were lost', () => {
    const r = compare(file(), file((t) => (t[49] === 'BUY' && (t[34] === 5 || t[34] === 8) ? null : t)));
    expect(r.totals).toEqual({ same: 18, changed: 0, only1: 2, only2: 0 });
    expect(differing(r).map((g) => g.id)).toEqual(['C2', 'session']);
  });

  it('sees a rerun with new ids and times as the same behaviour', () => {
    const r = compare(file(), file(rerun));
    expect(r.mode).toBe('behaviour');
    expect(r.totals).toEqual({ same: 15, changed: 0, only1: 0, only2: 0 });
    expect(r.groups[0]).toMatchObject({ id: 'C0', otherId: 'RC0', how: 'details' });
  });

  it('counts what the ignored tags hide, so a rerun is not taken for an identical file', () => {
    const same = compareFixFiles(file(), file(), 'session');
    expect([same.hidden, same.leftOut]).toEqual([0, 0]);
    const run = compareFixFiles(file(), file(rerun), 'behaviour');
    expect(run.totals).toMatchObject({ changed: 0, only1: 0, only2: 0 });
    expect(run.hidden).toBe(run.totals.same);
    expect(run.hiddenTags).toMatchObject({ 11: 15, 52: 15 });
    expect(run.leftOut).toBe(10); // five heartbeats in each file
  });
  it('shows changed behaviour in a rerun: another price, an outcome, a missing step', () => {
    const r = compare(file(), file((t) => {
      const n = rerun(t);
      if (t[11] === 'C1') return { ...n, ...(t[44] && { 44: 12 }) };
      if (t[17] === 'E2a') return { ...n, 150: 8, 39: 8 };
      return t[17] === 'E3b' ? null : n;
    }));
    const [c1, c2, c3] = differing(r);
    expect([c1.id, c1.how, c1.items[0].fields.map((f) => f.tag)]).toEqual(['C1', 'guess', ['44']]);
    expect([c2.id, c2.items[1].fields.map((f) => f.tag)]).toEqual(['C2', ['39', '150']]);
    expect([c3.id, c3.items.map((i) => i.status)]).toEqual(['C3', ['same', 'same', 'only1']]);
  });

  it('marks look-alike orders as a guess and keeps a replaced order together', () => {
    const alike = (t) => (t[55] ? { ...t, 55: 'AAPL' } : t);
    expect(compare(file(alike), file((t) => rerun(alike(t)))).groups.every((g) => g.how === 'guess')).toBe(true);
    const chain = parseFixFile('8=FIX.4.4|35=D|34=1|11=A|55=X|\n8=FIX.4.4|35=G|34=2|11=B|41=A|55=X|\n8=FIX.4.4|35=8|34=3|11=B|37=O|');
    expect(compareFixFiles(chain, chain, 'behaviour').groups.map((g) => [g.id, g.items.length])).toEqual([['A', 3]]);
  });

  it('compares repeating groups entry by entry', () => {
    const one = (party) => parseFixFile(`8=FIX.4.4|35=D|34=1|11=A|453=2|448=P1|448=${party}|`);
    expect(compareFixFiles(one('P2'), one('P3'), 'session').groups[0].items[0].fields).toEqual([{ tag: '448', val1: 'P2', val2: 'P3' }]);
  });
});

describe('reading and exporting', () => {
  it('recognises FIX behind a log prefix and counts other lines', () => {
    const text = 'started\n10:00:01 INFO 8=FIX.4.2^A9=5^A35=0^A34=3^A';
    expect(looksLikeFix(text)).toBe(true);
    expect(looksLikeFix('<fix major="4"/>')).toBe(false);
    const f = parseFixFile(text);
    expect([f.messages.length, f.otherLines, f.messages[0].tags[34], f.messages[0].lineNumber]).toEqual([1, 1, '3', 2]);
  });

  it('writes one CSV line per difference and defuses formulas', () => {
    const a = parseFixFile('8=FIX.4.4|35=D|34=1|11=A|58=x|44=-1|');
    const b = parseFixFile('8=FIX.4.4|35=D|34=1|11=A|58==HYPERLINK("u")|44=-2|');
    const lines = differencesCsv(compareFixFiles(a, b, 'session').groups).split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain(`"'=HYPERLINK(""u"")"`);
    expect(lines[2]).toContain('"-1","-2"');
  });
});
