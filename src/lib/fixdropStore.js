// What the server keeps for FixDrop: mailboxes that let two devices find each other, and sealed bundles waiting
// behind secure links. All of it is encrypted in the browser. Each function changes one plain state object, so the
// same rules run on this process's memory and on shared storage (see sharedRooms.js).

export const LIMITS = {
  roomTtlMs: 30 * 60 * 1000,
  maxMail: 60,
  maxMailBytes: 32 * 1024,
  maxLinkBytes: 6 * 1024 * 1024,
  maxTotalBytes: 128 * 1024 * 1024,
  maxEntries: 2000,
  maxWrongTries: 10,
  linkHours: [1, 8, 24],
  linkDownloads: ['all', 1, 5, 25], // 'all': as often as wanted until it expires
  maxUsesKept: 500,
};

export class StoreError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const ADDRESS = /^[\w-]{43}$/; // a SHA-256 in base64url
export const isRoom = (id) => typeof id === 'string' && /^[\w-]{22}$/.test(id);
export const isLink = isRoom;
const needAddress = (value, name) => {
  if (typeof value !== 'string' || !ADDRESS.test(value)) throw new StoreError(`${name} is missing or malformed.`);
  return value;
};

// ── Rooms ────────────────────────────────────────────────────────────────────
// `me` is the caller's address, already proven by its secret.

export const openRoom = (state, me) => {
  if (state && state.host !== me) throw new StoreError('This room is already open.', 409);
  return { state: state || { host: me, mail: [], touched: 0 }, result: {} };
};

const inRoom = (state) => {
  if (!state) throw new StoreError('There is no open room with this code.', 404);
  return state;
};

export const sendMail = (state, me, { to, data }) => {
  inRoom(state);
  const target = to === 'host' ? state.host : needAddress(to, 'Receiver');
  if (typeof data !== 'string' || !data || data.length > LIMITS.maxMailBytes) throw new StoreError('The message is empty or too large.', 413);
  if (state.mail.length >= LIMITS.maxMail) throw new StoreError('The room is busy. Try again in a moment.', 429);
  return { state: { ...state, mail: [...state.mail, { from: me, to: target, data }] }, result: {} };
};

export const takeMail = (state, me, now) => {
  inRoom(state);
  const mine = state.mail.filter((m) => m.to === me);
  const minute = Math.floor(now / 60_000); // written once a minute while in use, which is what keeps the room open
  const next = mine.length || (state.host === me && state.touched !== minute)
    ? { ...state, touched: minute, mail: state.mail.filter((m) => m.to !== me) }
    : state;
  return { state: next, result: { mail: mine.map(({ from, data }) => ({ from, data })) } };
};

export const closeRoom = (state, me) => {
  if (state && state.host !== me) throw new StoreError('Only the device that opened the room can close it.', 403);
  return { state: null, result: {} };
};

// ── Secure links ─────────────────────────────────────────────────────────────

export const createLink = ({ data, bytes, proof, owner, passcode, hours, downloads }, now) => {
  needAddress(proof, 'Proof');
  needAddress(owner, 'Owner');
  if (!bytes) throw new StoreError('There is nothing to share.');
  if (!LIMITS.linkHours.includes(hours)) throw new StoreError(`A link can last ${LIMITS.linkHours.join(', ')} hours.`);
  if (!LIMITS.linkDownloads.includes(downloads)) throw new StoreError(`A link can allow ${LIMITS.linkDownloads.join(', ')} downloads.`);
  return { data, bytes, proof, owner, passcode: Boolean(passcode), downloads, used: [], wrong: 0, expires: now + hours * 3_600_000 };
};

const ready = (state, now) => {
  if (!state || state.expires <= now) throw new StoreError('This link has expired, was deleted, or never existed.', 404);
  if (!state.data) throw new StoreError(state.wrong >= LIMITS.maxWrongTries ? 'This link was locked after too many wrong passcodes.' : 'This link has already been used.', 410);
  return state;
};

export const describeLink = (state, now) => {
  const s = ready(state, now);
  return { state, result: { bytes: s.bytes, passcode: s.passcode, left: s.downloads === 'all' ? null : s.downloads - s.used.length, expires: s.expires } };
};

/** Hands out the bundle to someone who proves they hold the link (and passcode). The last allowed download deletes the data. */
export const collectLink = (state, proof, now) => {
  const s = ready(state, now);
  if (s.proof !== proof) {
    const wrong = s.wrong + 1;
    const locked = wrong >= LIMITS.maxWrongTries;
    return { state: { ...s, wrong, data: locked ? null : s.data }, result: { denied: true, triesLeft: LIMITS.maxWrongTries - wrong } };
  }
  const used = [...s.used, now].slice(-LIMITS.maxUsesKept);
  return { state: { ...s, used, data: s.downloads !== 'all' && used.length >= s.downloads ? null : s.data }, result: { data: s.data } };
};

export const linkStatus = (state, owner, now) => {
  if (!state || state.expires <= now) return { state: null, result: { gone: true } };
  if (state.owner !== owner) throw new StoreError('Only the device that made this link can manage it.', 403);
  return { state, result: { used: state.used, downloads: state.downloads, expires: state.expires, locked: state.wrong >= LIMITS.maxWrongTries } };
};

export const deleteLink = (state, owner, now) => {
  linkStatus(state, owner, now);
  return { state: null, result: {} };
};

// ── This process's memory ────────────────────────────────────────────────────

const weight = (state) => (state.data?.length || 0) + (state.mail || []).reduce((n, m) => n + m.data.length, 0) + 512;

/** Same contract as updateSharedRoom: `change(state)` gives { state, result, ttlMs? }; a null state deletes. */
export class MemoryRooms {
  constructor({ now = Date.now, limits = LIMITS } = {}) {
    Object.assign(this, { now, limits, entries: new Map(), bytes: 0 });
  }

  update(key, ttlMs, change) {
    const now = this.now();
    for (const [k, e] of this.entries) if (e.until <= now) this.#drop(k);
    const old = this.entries.get(key);
    const { state, result, ttlMs: ttl = ttlMs } = change(old?.state ?? null);
    if (!state) this.#drop(key);
    else if (state !== old?.state) {
      const size = weight(state);
      if (this.bytes - (old?.size || 0) + size > this.limits.maxTotalBytes || (!old && this.entries.size >= this.limits.maxEntries)) {
        throw new StoreError('FixDrop is full right now. Try again later, or connect the devices directly.', 507);
      }
      this.#drop(key);
      this.entries.set(key, { state, size, until: now + ttl });
      this.bytes += size;
    }
    return result;
  }

  #drop(key) {
    this.bytes -= this.entries.get(key)?.size || 0;
    this.entries.delete(key);
  }
}
