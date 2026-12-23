// The log shared between tools. Small logs live in localStorage only; a shortened log also has its
// full text in IndexedDB. Without IndexedDB everything still works on the shortened copy, and the
// loaders name what is incomplete so the interface can say so.

import { fullLogStore } from './fullLogStore';
import { FILES_KEY, PASTED_KEY, isShortenedText, isShortenedEntry, saveLogFiles, stripMarker, toCachedText } from './logCache';

export const LOG_SAVED_EVENT = 'fixify-log-saved';

// Changes after every full save, which also tells other tabs that IndexedDB is ready.
const SAVE_ID_KEY = 'fixify-logs-full-id';

const announce = () => globalThis.window?.dispatchEvent(new Event(LOG_SAVED_EVENT));

// Writes are queued so that a slow large write can never land after a newer one.
let queue = Promise.resolve();
const enqueue = (work) => (queue = queue.then(work, work));

async function keepFull({ store, storage }, key, value) {
  try {
    await store.put(key, value);
    storage.setItem(SAVE_ID_KEY, `${Date.now()}-${Math.random()}`);
  } catch (e) {
    console.warn(`[logs] full copy of "${key}" was not stored; tools will see the shortened copy.`, e);
    await store.delete(key).catch(() => {});
  }
  announce();
}

const read = async (store, key) => {
  await queue;
  return store.get(key).catch(() => undefined);
};

/** Saves pasted text. Resolves once the full copy, if one is needed, is stored. */
export function savePastedLog(text, { storage = localStorage, store = fullLogStore } = {}) {
  const cached = toCachedText(text);
  storage.setItem(PASTED_KEY, cached);
  // A shortened copy that was restored and saved again is not the full text.
  return cached !== text && !isShortenedText(text) ? enqueue(() => keepFull({ store, storage }, 'pasted', text)) : Promise.resolve();
}

/** Saves loaded files. Same contract as savePastedLog. */
export function saveFilesLog(files, delimiter, { storage = localStorage, store = fullLogStore } = {}) {
  const outcome = saveLogFiles(storage, files, delimiter);
  if (outcome === 'none' || files.some(isShortenedEntry)) return Promise.resolve();
  const cached = JSON.parse(storage.getItem(FILES_KEY));
  if (!cached.some((f) => f.contentTruncated)) return Promise.resolve();
  const full = files.map(({ name, content }) => ({ name, content: content || '' }));
  return enqueue(() => keepFull({ store, storage }, 'files', full));
}

/** Pasted text in full where possible: { text, incomplete: [names] }. */
export async function loadPastedLog({ storage = localStorage, store = fullLogStore } = {}) {
  const cached = storage.getItem(PASTED_KEY) || '';
  if (!isShortenedText(cached, storage)) return { text: cached, incomplete: [] };
  const full = await read(store, 'pasted');
  if (typeof full === 'string' && full.startsWith(stripMarker(cached))) return { text: full, incomplete: [] };
  return { text: cached, incomplete: ['pasted text'] };
}

/** Cached file entries with full content where possible: { files, incomplete: [names] }. */
export async function loadLogFiles({ storage = localStorage, store = fullLogStore } = {}) {
  let entries;
  try {
    entries = JSON.parse(storage.getItem(FILES_KEY));
  } catch {}
  if (!Array.isArray(entries)) return { files: [], incomplete: [] };
  if (!entries.some(isShortenedEntry)) return { files: entries, incomplete: [] };
  const full = (await read(store, 'files')) || [];
  const incomplete = [];
  const files = entries.map((entry, i) => {
    if (!isShortenedEntry(entry)) return entry;
    const match = full[i]?.name === entry.name && full[i].content.startsWith(stripMarker(entry.content));
    if (match) return { ...entry, content: full[i].content, contentTruncated: false };
    incomplete.push(entry.name || 'unnamed file');
    return entry;
  });
  return { files, incomplete };
}

// Several components ask for the same log on every focus; do not copy 50 MB out of IndexedDB each time.
let memo = null;

/** The log other tools should analyse: pasted text if there is any, otherwise the loaded files. */
export async function loadSharedLog(options) {
  const storage = options?.storage ?? localStorage;
  const key = [PASTED_KEY, FILES_KEY, SAVE_ID_KEY].map((k) => storage.getItem(k));
  if (memo && memo.storage === storage && memo.key.every((v, i) => v === key[i])) return memo.log;
  let log = await loadPastedLog(options);
  if (!log.text.trim()) {
    const { files, incomplete } = await loadLogFiles(options);
    log = { text: files.map((f) => f.content || '').join('\n'), incomplete };
  }
  if (log.incomplete.length === 0) memo = { storage, key, log };
  return log;
}

export function clearSharedLog({ storage = localStorage, store = fullLogStore } = {}) {
  storage.removeItem(FILES_KEY);
  storage.removeItem(PASTED_KEY);
  storage.removeItem(SAVE_ID_KEY);
  memo = null;
  return enqueue(async () => {
    await Promise.allSettled([store.delete('files'), store.delete('pasted')]);
    announce();
  });
}
