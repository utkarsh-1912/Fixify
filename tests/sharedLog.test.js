import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { savePastedLog, saveFilesLog, loadPastedLog, loadLogFiles, loadSharedLog, clearSharedLog } from '@/lib/sharedLog';
import { FILES_KEY, PASTED_KEY } from '@/lib/logCache';

const makeStorage = () => {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, String(v)), removeItem: (k) => void data.delete(k) };
};
const makeStore = ({ failPut = false, failAll = false, delay = () => 0 } = {}) => {
  const data = new Map();
  const act = async (fn, ms = 0) => {
    await new Promise((r) => setTimeout(r, ms));
    if (failAll) throw new Error('unavailable');
    return fn();
  };
  return {
    data,
    get: (k) => act(() => data.get(k)),
    put: (k, v) => act(() => { if (failPut) throw new Error('quota'); data.set(k, v); }, delay(v)),
    delete: (k) => act(() => void data.delete(k)),
  };
};
const big = (c, n = 2_000_000) => c.repeat(n);

let env;
beforeEach(() => { env = { storage: makeStorage(), store: makeStore() }; vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => vi.restoreAllMocks());

describe('shared log', () => {
  it('keeps small logs in localStorage only, in the existing format', async () => {
    await savePastedLog('35=D', env);
    expect(env.storage.getItem(PASTED_KEY)).toBe('35=D');
    expect(env.store.data.size).toBe(0);
    expect(await loadSharedLog(env)).toEqual({ text: '35=D', incomplete: [] });
  });

  it('returns a large pasted log in full', async () => {
    await savePastedLog(big('x'), env);
    const { text, incomplete } = await loadSharedLog(env);
    expect(text.length).toBe(2_000_000);
    expect(incomplete).toEqual([]);
  });

  it('returns large files in full, in order, alongside small ones', async () => {
    await saveFilesLog([{ name: 'a', content: 'small' }, { name: 'b', content: big('y') }], '|', env);
    const { text, incomplete } = await loadSharedLog(env);
    expect(text).toBe(`small\n${big('y')}`);
    expect(incomplete).toEqual([]);
  });

  it('prefers pasted text over files, as every tool did before', async () => {
    await saveFilesLog([{ name: 'a', content: 'file' }], '|', env);
    await savePastedLog('pasted', env);
    expect((await loadSharedLog(env)).text).toBe('pasted');
  });

  it('never returns an outdated full copy', async () => {
    await savePastedLog(big('x'), env);
    env.storage.setItem(PASTED_KEY, 'replaced by an older app version');
    expect((await loadPastedLog(env)).text).toBe('replaced by an older app version');
    await savePastedLog(big('z'), env);
    env.store.data.set('pasted', big('x'));
    expect((await loadPastedLog(env)).incomplete).toEqual(['pasted text']);
  });

  it('does not overwrite the full copy when a shortened copy is saved again', async () => {
    await savePastedLog(big('x'), env);
    await savePastedLog(env.storage.getItem(PASTED_KEY), env);
    expect((await loadPastedLog(env)).text.length).toBe(2_000_000);
    await saveFilesLog([{ name: 'b', content: big('y') }], '|', env);
    await saveFilesLog(JSON.parse(env.storage.getItem(FILES_KEY)), '|', env);
    expect((await loadLogFiles(env)).files[0].content.length).toBe(2_000_000);
  });

  it('keeps the newest of two overlapping saves', async () => {
    env.store = makeStore({ delay: (v) => (v[0] === 'a' ? 60 : 0) });
    savePastedLog(big('a'), env);
    savePastedLog(big('b'), env);
    expect((await loadPastedLog(env)).text[0]).toBe('b');
    expect((await loadPastedLog(env)).incomplete).toEqual([]);
  });

  it.each([['unavailable', { failAll: true }], ['full', { failPut: true }]])('reports the log as incomplete when IndexedDB is %s', async (_n, options) => {
    env.store = makeStore(options);
    await savePastedLog(big('x'), env);
    expect((await loadSharedLog(env)).incomplete).toEqual(['pasted text']);
    env.storage.removeItem(PASTED_KEY);
    await saveFilesLog([{ name: 'b.log', content: big('y') }], '|', env);
    expect((await loadSharedLog(env)).incomplete).toEqual(['b.log']);
  });

  it('clears both places, and survives corrupt data', async () => {
    await savePastedLog(big('x'), env);
    await clearSharedLog(env);
    expect(env.store.data.size).toBe(0);
    env.storage.setItem(FILES_KEY, '{oops');
    expect(await loadSharedLog(env)).toEqual({ text: '', incomplete: [] });
  });
});
