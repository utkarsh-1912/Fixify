import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as chat from '@/app/chat/api/messages/route';
import * as fixdrop from '@/app/api/fixdrop/route';
import * as links from '@/app/api/fixdrop/link/route';
import * as health from '@/app/api/health/route';
import { newIdentity } from '@/lib/fixdrop/crypto';

// A stand-in for the Redis REST service. EVAL runs the save script's rule: write only if unchanged.
let data, sets, down;
const run = ([command, ...a]) => {
  switch (command) {
    case 'PING': return 'PONG';
    case 'GET': return data.get(a[0]) ?? null;
    case 'EVAL': {
      const [, , key, version, value] = a;
      if ((data.get(key) ?? '').slice(0, 36) !== version) return 0;
      if (value === '') data.delete(key);
      else data.set(key, value);
      return 1;
    }
    case 'ZADD': sets.add(a[2]); return 1;
    case 'ZREM': sets.delete(a[1]); return 1;
    case 'ZRANGE': return [...sets];
    case 'ZREMRANGEBYSCORE': return 0;
    default: throw new Error(command);
  }
};

const url = 'http://localhost/api';
const post = (route, body) => route.POST(new Request(url, { method: 'POST', body: JSON.stringify(body) }));
const get = async (route, query) => (await route.GET(new Request(`${url}?${new URLSearchParams(query)}`))).json();
const send = (id, senderId = 'u1') => post(chat, { action: 'send', roomId: 'desk', message: { id, senderId, text: 'v2.x' } });

beforeEach(() => {
  [data, sets, down] = [new Map(), new Set(), false];
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'http://redis.test');
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'secret-token');
  vi.stubGlobal('fetch', async (_, { body, headers }) => {
    expect(headers.Authorization).toBe('Bearer secret-token');
    if (down) throw new TypeError('connect failed');
    await new Promise((r) => setTimeout(r, Math.random() * 3));
    return Response.json({ result: run(JSON.parse(body)) });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('chat in shared storage', () => {
  it('keeps messages, owner and room list outside this process', async () => {
    expect((await send('m1')).status).toBe(200);
    expect(global.chatMessagesDb.desk).toBeUndefined();
    const room = await get(chat, { roomId: 'desk', userId: 'u2', username: 'Sam' });
    expect(room.messages.map((m) => m.id)).toEqual(['m1']);
    expect(room.analytics.present).toEqual([{ username: 'Sam' }]);
    expect((await get(chat, {})).rooms).toEqual(['desk']);
    expect((await post(chat, { action: 'delete_room', roomId: 'desk', userId: 'u2' })).status).toBe(403);
    expect((await post(chat, { action: 'delete_room', roomId: 'desk', userId: 'u1' })).status).toBe(200);
    expect(data.size + sets.size).toBe(0);
  });

  it('loses nothing when requests save at the same moment', async () => {
    const results = await Promise.all(['a', 'b', 'c', 'd'].map((id) => send(id)));
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    const { messages } = await get(chat, { roomId: 'desk' });
    expect(messages.map((m) => m.id).sort()).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('FixDrop in shared storage', () => {
  const call = async (route, method, q, who, body, headers) => {
    const res = await route[method](new Request(`${url}?${new URLSearchParams(q)}`, { method, body, headers: { 'x-fixdrop-secret': who.secret, ...headers } }));
    return res.headers.get('content-type').includes('json') ? res.json() : new Uint8Array(await res.arrayBuffer());
  };

  it('passes messages between devices and leaves nothing behind', async () => {
    const [host, guest] = [await newIdentity(), await newIdentity()];
    const room = 'B'.repeat(22);
    const say = (who, message) => call(fixdrop, 'POST', {}, who, JSON.stringify({ room, ...message }));
    await say(host, { action: 'open' });
    await Promise.all(['a', 'b', 'c'].map((data) => say(guest, { action: 'send', to: 'host', data })));
    expect((await call(fixdrop, 'GET', { room }, host)).mail.map((m) => m.data).sort()).toEqual(['a', 'b', 'c']);
    expect((await call(fixdrop, 'GET', { room }, host)).mail).toEqual([]);
    await call(fixdrop, 'DELETE', { room }, host);
    expect(data.size).toBe(0);
  });

  it('gives a one-time link to only one of two people asking at once', async () => {
    const who = await newIdentity();
    const proof = { 'x-fixdrop-proof': 'p'.repeat(43) };
    const { id } = await call(links, 'PUT', { hours: 8, downloads: 1 }, who, new Uint8Array([7, 8]), proof);
    const got = await Promise.all([1, 2].map(() => call(links, 'POST', { id }, who, undefined, proof)));
    expect(got.filter((g) => g instanceof Uint8Array)).toEqual([new Uint8Array([7, 8])]);
  });
});

describe('the settings Vercel makes', () => {
  it('are used when an Upstash database is connected there, and links then last as asked', async () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
    vi.stubEnv('VERCEL', '1');
    expect(await get(fixdrop, {})).toMatchObject({ linksLast: 'minutes' });
    vi.stubEnv('KV_REST_API_URL', 'http://redis.test');
    vi.stubEnv('KV_REST_API_TOKEN', 'secret-token');
    expect(await get(fixdrop, {})).toMatchObject({ linksLast: 'asked' });
    expect(await (await health.GET()).json()).toEqual({ status: 'ok', storage: 'redis' });
  });
});

describe('health check', () => {
  it('reports storage, and 503 without leaking the token when it is down', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await (await health.GET()).json()).toEqual({ status: 'ok', storage: 'redis' });
    down = true;
    expect((await health.GET()).status).toBe(503);
    expect((await send('m1')).status).toBe(503);
    expect(log.mock.calls.join()).not.toMatch(/secret-token|v2\.x/);
    log.mockRestore();
    vi.unstubAllEnvs();
    expect(await (await health.GET()).json()).toEqual({ status: 'ok', storage: 'memory' });
  });
});
