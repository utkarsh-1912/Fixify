import { describe, it, expect, vi, afterEach } from 'vitest';
import { saveLogFiles, isShortenedEntry, isShortenedText, stripMarker, toCachedText, FILES_KEY, PASTED_KEY } from '@/lib/logCache';
import { installSafeStorage } from '@/lib/safeStorage';

// Storage with a real quota, wrapped by the app's own guard exactly as in the browser.
function makeStorage(quota = Infinity) {
  class FakeStorage {
    data = new Map();
    getItem(k) { return this.data.has(k) ? this.data.get(k) : null; }
    removeItem(k) { this.data.delete(k); }
    setItem(k, v) {
      if (String(v).length > quota) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      this.data.set(k, String(v));
    }
  }
  installSafeStorage(FakeStorage);
  return new FakeStorage();
}
const saved = (s) => JSON.parse(s.getItem(FILES_KEY));
const line = { raw: '35=D' };
// What a tool would be told is incomplete, judged from localStorage alone.
const findTruncatedLogs = (s) => [
  ...(isShortenedText(s.getItem(PASTED_KEY), s) ? ['pasted text'] : []),
  ...(s.getItem(FILES_KEY)?.startsWith('[') ? saved(s).filter(isShortenedEntry).map((f) => f.name) : []),
];

afterEach(() => vi.restoreAllMocks());

describe('log cache', () => {
  it('keeps the stored format for a log that fits', () => {
    const s = makeStorage();
    expect(saveLogFiles(s, [{ name: 'a.log', content: 'x', parsedLines: [line] }], '|')).toBe('full');
    expect(saved(s)).toEqual([{ name: 'a.log', content: 'x', parsedDelimiter: '|', parsedLines: [line], isTruncatedInCache: false, contentTruncated: false }]);
    expect(findTruncatedLogs(s)).toEqual([]);
  });

  it('falls back to a shorter, flagged copy when the guard absorbs the quota error', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const s = makeStorage(700_000);
    expect(saveLogFiles(s, [{ name: 'big.log', content: 'x'.repeat(900_000), parsedLines: [line] }], '|')).toBe('compact');
    expect(saved(s)[0].parsedLines).toEqual([]);
    expect(findTruncatedLogs(s)).toEqual(['big.log']);
  });

  it('keeps the names when many files leave no room for content', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const s = makeStorage(5_000);
    const files = ['a', 'b', 'c'].map((name) => ({ name, content: 'x'.repeat(600_000) }));
    expect(saveLogFiles(s, files, '|')).toBe('compact');
    expect(findTruncatedLogs(s)).toEqual(['a', 'b', 'c']);
  });

  it('strips exactly the notice it added', () => {
    const text = 'x'.repeat(1_000_001);
    expect(stripMarker(toCachedText(text))).toBe(text.slice(0, 1_000_000));
    expect(stripMarker('35=D')).toBe('35=D');
  });

  it('reports none when even the short copy does not fit', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const s = makeStorage(100);
    expect(saveLogFiles(s, [{ name: 'a', content: 'x'.repeat(500) }], '|')).toBe('none');
    expect(s.getItem(FILES_KEY)).toBeNull();
  });

  it('still flags a shortened copy after it is restored and saved again', () => {
    const s = makeStorage();
    saveLogFiles(s, [{ name: 'a', content: 'x'.repeat(1_200_000) }], '|');
    saveLogFiles(s, saved(s), '|');
    saveLogFiles(s, saved(s), '|');
    expect(findTruncatedLogs(s)).toEqual(['a']);
  });

  it('does not warn when only the parsed preview was cut, since tools read the content', () => {
    const s = makeStorage();
    saveLogFiles(s, [{ name: 'a', content: 'x', parsedLines: Array(2001).fill(line) }], '|');
    expect(saved(s)[0].isTruncatedInCache).toBe(true);
    expect(findTruncatedLogs(s)).toEqual([]);
  });

  it('flags pasted text cut by the main page or by workspace sharing', () => {
    const s = makeStorage();
    s.setItem(PASTED_KEY, toCachedText('x'.repeat(1_000_001)));
    expect(findTruncatedLogs(s)).toEqual(['pasted text']);
    s.setItem(PASTED_KEY, 'cut');
    s.setItem('fixify_workspace_session', JSON.stringify({ rawText: 'cut', truncated: true }));
    expect(findTruncatedLogs(s)).toEqual(['pasted text']);
    s.setItem(PASTED_KEY, 'something newer and complete');
    expect(findTruncatedLogs(s)).toEqual([]);
  });

  it('ignores corrupt data and logs that merely mention the marker', () => {
    const s = makeStorage();
    s.setItem(FILES_KEY, '{oops');
    s.setItem(PASTED_KEY, '... [Log Text Truncated in Local Cache to Save Storage Space]\n35=D');
    expect(findTruncatedLogs(s)).toEqual([]);
  });
});
