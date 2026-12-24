import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as chat from '@/app/chat/api/messages/route';
import * as fixdrop from '@/app/api/fixdrop/route';
import * as health from '@/app/api/health/route';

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
  it('shares items and delivers a broadcast signal once per device', async () => {
    await post(fixdrop, { pin: '4821', type: 'text', content: 'hello' });
    await post(fixdrop, { pin: '4821', action: 'signal', sender: 'A', signal: { kind: 'offer' } });
    expect((await get(fixdrop, { pin: '4821' })).items.map((i) => i.content)).toEqual(['hello']);
    const signals = async (peerId) => (await get(fixdrop, { pin: '4821', action: 'signal', peerId })).signals.length;
    expect([await signals('B'), await signals('B'), await signals('C'), await signals('A')]).toEqual([1, 0, 1, 0]);
    await fixdrop.DELETE(new Request(`${url}?pin=4821`, { method: 'DELETE' }));
    expect(data.size).toBe(0);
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
