// Optional shared storage for chat and FixDrop rooms, so several server processes see the same rooms.
// Off by default: without a pair of settings below, rooms live in this process's memory.
// Speaks the Upstash Redis REST protocol, which needs no client library and works on serverless hosts.

const PREFIX = 'fixify:';
const VERSION_LENGTH = 36; // a UUID in front of the JSON; a save succeeds only if it is still the one read

const SAVE = `
local current = redis.call('GET', KEYS[1])
if (current and string.sub(current, 1, ${VERSION_LENGTH}) or '') ~= ARGV[1] then return 0 end
if ARGV[2] == '' then redis.call('DEL', KEYS[1]) else redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[3]) end
return 1`;

// Vercel names the same two settings KV_… when an Upstash database is connected to a project there.
const settings = () => {
  const { UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN, KV_REST_API_URL, KV_REST_API_TOKEN } = process.env;
  if (UPSTASH_REDIS_REST_URL && UPSTASH_REDIS_REST_TOKEN) return { url: UPSTASH_REDIS_REST_URL, token: UPSTASH_REDIS_REST_TOKEN };
  return { url: KV_REST_API_URL, token: KV_REST_API_TOKEN };
};

export const usesSharedRooms = () => {
  const { url, token } = settings();
  return !!(url && token);
};

const unavailable = (reason) => Object.assign(new Error(`Room storage is unavailable (${reason}).`), { status: 503 });

export async function redis(...command) {
  const { url, token } = settings();
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(command),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    throw unavailable(e.name);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body || body.error) throw unavailable(`${command[0]} returned ${res.status}`);
  return body.result;
}

/**
 * Loads a room, lets `change(state)` work on it and saves the outcome, retrying when another request
 * saved in between. `change` gets null for a new room and returns { state, result }; a null state deletes, and `ttlMs` replaces the default.
 */
export async function updateSharedRoom(key, ttlMs, change) {
  for (let attempt = 0; attempt < 8; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, Math.random() * 40 * attempt));
    const saved = await redis('GET', PREFIX + key);
    const json = saved ? saved.slice(VERSION_LENGTH) : '';
    const { state, result, ttlMs: ttl = ttlMs } = await change(json ? JSON.parse(json) : null);
    const next = state ? JSON.stringify(state) : '';
    if (next === json) return result;
    const value = next && crypto.randomUUID() + next;
    if (await redis('EVAL', SAVE, 1, PREFIX + key, saved ? saved.slice(0, VERSION_LENGTH) : '', value, ttl)) return result;
  }
  throw unavailable('busy');
}

// Names of recently used rooms, for the "active rooms" list.
export async function listSharedRooms(kind, ttlMs) {
  await redis('ZREMRANGEBYSCORE', `${PREFIX}${kind}-rooms`, 0, Date.now() - ttlMs);
  return redis('ZRANGE', `${PREFIX}${kind}-rooms`, 0, -1);
}
export const touchSharedRoom = (kind, id) => redis('ZADD', `${PREFIX}${kind}-rooms`, Date.now(), id);
export const forgetSharedRoom = (kind, id) => redis('ZREM', `${PREFIX}${kind}-rooms`, id);
