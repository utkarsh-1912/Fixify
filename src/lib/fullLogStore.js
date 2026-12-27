// Full copies of logs that are too big for localStorage, held in IndexedDB. The records are
// 'files' ([{ name, content }]), 'pasted' (a string) and 'tool:<name>' (see rememberedLog.js). localStorage (see logCache.js) remains the
// index: a record here is only used when it extends the shortened copy found there.

const DB_NAME = 'fixify-logs';
const STORE = 'full';

const settle = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('blocked'));
  });

let dbPromise;
function openDb() {
  dbPromise ??= (async () => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    return settle(request);
  })().catch((e) => {
    dbPromise = undefined; // let a later call try again
    throw e;
  });
  return dbPromise;
}

async function run(mode, action) {
  const tx = (await openDb()).transaction(STORE, mode);
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = tx.onerror = () => reject(tx.error); // quota errors arrive here, not on the request
  });
  const request = action(tx.objectStore(STORE));
  await done;
  return request.result;
}

export const fullLogStore = {
  get: (key) => run('readonly', (s) => s.get(key)),
  put: (key, value) => run('readwrite', (s) => s.put(value, key)),
  delete: (key) => run('readwrite', (s) => s.delete(key)),
  clear: () => run('readwrite', (s) => s.clear()),
};
