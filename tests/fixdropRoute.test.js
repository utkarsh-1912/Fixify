import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as rooms from '@/app/api/fixdrop/route';
import * as links from '@/app/api/fixdrop/link/route';
import { newIdentity } from '@/lib/fixdrop/crypto';
import { LIMITS, MemoryRooms } from '@/lib/fixdropStore';

const url = 'http://localhost/api/fixdrop';
const ROOM = 'A'.repeat(22);
const PROOF = 'p'.repeat(43);
let n = 0;
const call = async (route, method, { q = {}, who, body, headers = {} } = {}) => {
  const res = await route[method](new Request(`${url}?${new URLSearchParams(q)}`, {
    method, body: body && !(body instanceof Uint8Array) ? JSON.stringify(body) : body,
    headers: { ...headers, 'x-forwarded-for': `10.0.0.${n % 250}`, ...(who && { 'x-fixdrop-secret': who.secret }) },
  }));
  const isJson = res.headers.get('content-type').includes('json');
  return { status: res.status, ...(isJson ? await res.json() : { bytes: new Uint8Array(await res.arrayBuffer()) }) };
};
const room = (who, action, more) => call(rooms, 'POST', { who, body: { action, room: ROOM, ...more } });
const mail = async (who) => (await call(rooms, 'GET', { who, q: { room: ROOM } })).mail?.map((m) => m.data);
const share = (who, { hours = 1, downloads = 1, bytes = new Uint8Array([1, 2, 3]), proof = PROOF } = {}) =>
  call(links, 'PUT', { who, q: { hours, downloads }, body: bytes, headers: { 'x-fixdrop-proof': proof } });
const collect = (id, proof = PROOF) => call(links, 'POST', { q: { id }, headers: { 'x-fixdrop-proof': proof } });

beforeEach(() => {
  n++;
  delete globalThis.__fixdropRooms;
});

describe('rooms', () => {
  it('delivers a message once, only to the device it is for', async () => {
    const [host, guest, other] = [await newIdentity(), await newIdentity(), await newIdentity()];
    expect((await room(guest, 'send', { to: 'host', data: 'x' })).status).toBe(404);
    expect((await room(host, 'open')).success).toBe(true);
    await room(guest, 'send', { to: 'host', data: 'hello' });
    expect(await mail(other)).toEqual([]);
    expect(await mail(guest)).toEqual([]);
    expect(await mail(host)).toEqual(['hello']);
    expect(await mail(host)).toEqual([]);
    await room(host, 'send', { to: guest.address, data: 'offer' });
    expect(await mail(other)).toEqual([]);
    expect(await mail(guest)).toEqual(['offer']);
  });

  it('cannot be taken over or closed by another device', async () => {
    const [host, other] = [await newIdentity(), await newIdentity()];
    await room(host, 'open');
    expect((await room(other, 'open')).status).toBe(409);
    expect((await call(rooms, 'DELETE', { who: other, q: { room: ROOM } })).status).toBe(403);
    expect((await call(rooms, 'DELETE', { who: host, q: { room: ROOM } })).success).toBe(true);
    expect((await call(rooms, 'GET', { who: host, q: { room: ROOM } })).status).toBe(404);
  });

  it('answers bad requests with 4xx', async () => {
    const who = await newIdentity();
    expect((await call(rooms, 'GET', { q: { room: ROOM } })).status).toBe(401);
    expect((await call(rooms, 'GET', { who, q: { room: '7492' } })).status).toBe(400);
    expect((await room(who, 'constructor')).status).toBe(400);
    await room(who, 'open');
    expect((await room(who, 'send', { to: 'nobody', data: 'x' })).status).toBe(400);
    expect((await room(who, 'send', { to: 'host', data: 'x'.repeat(LIMITS.maxMailBytes + 1) })).status).toBe(413);
  });

  it('uses the connection servers from the settings', async () => {
    vi.stubEnv('FIXDROP_ICE_SERVERS', '[{"urls":"turn:relay.test"}]');
    expect((await call(rooms, 'GET')).iceServers).toEqual([{ urls: 'turn:relay.test' }]);
    vi.unstubAllEnvs();
  });
});

describe('secure links', () => {
  it('hands the bundle out as often as allowed, then deletes it', async () => {
    const who = await newIdentity();
    const { id } = await share(who);
    expect(await call(links, 'GET', { q: { id } })).toMatchObject({ bytes: 3, left: 1, passcode: false });
    expect([...(await collect(id)).bytes]).toEqual([1, 2, 3]);
    expect((await collect(id)).status).toBe(410);
    expect((await call(links, 'GET', { who, q: { id, mine: 1 } })).used).toHaveLength(1);
    expect(JSON.stringify([...globalThis.__fixdropRooms.entries.values()])).toContain('"data":null');
  });

  it('hands the bundle out for the whole time when no number is set', async () => {
    const start = Date.now();
    const who = await newIdentity();
    const { id } = await share(who, { hours: 24, downloads: 'all' });
    for (const hour of [0, 1.1, 12, 23.9]) {
      vi.useFakeTimers({ now: start + hour * 3_600_000, toFake: ['Date'] });
      expect([...(await collect(id)).bytes]).toEqual([1, 2, 3]);
      expect(await call(links, 'GET', { q: { id } })).toMatchObject({ left: null });
    }
    vi.useFakeTimers({ now: start + 24.1 * 3_600_000, toFake: ['Date'] });
    expect((await collect(id)).status).toBe(404);
    vi.useRealTimers();
  });

  it('says how long links last here', async () => {
    expect(await call(rooms, 'GET')).toMatchObject({ linksLast: 'restart', maxLinkBytes: LIMITS.maxLinkBytes });
    vi.stubEnv('VERCEL', '1');
    expect(await call(rooms, 'GET')).toMatchObject({ linksLast: 'minutes', maxLinkBytes: 4 * 1024 * 1024 });
    vi.unstubAllEnvs();
  });

  it('locks after ten wrong passcodes, and a wrong one uses no download', async () => {
    const { id } = await share(await newIdentity());
    expect((await collect(id, 'w'.repeat(43))).error).toMatch(/9 tries left/);
    expect((await call(links, 'GET', { q: { id } })).left).toBe(1);
    for (let i = 0; i < 9; i++) await collect(id, 'w'.repeat(43));
    expect((await collect(id)).status).toBe(410);
  });

  it('lets only its maker see or delete it', async () => {
    const [who, other] = [await newIdentity(), await newIdentity()];
    const { id } = await share(who, { downloads: 5 });
    expect((await call(links, 'GET', { who: other, q: { id, mine: 1 } })).status).toBe(403);
    expect((await call(links, 'DELETE', { who: other, q: { id } })).status).toBe(403);
    expect((await call(links, 'DELETE', { who, q: { id } })).success).toBe(true);
    expect((await collect(id)).status).toBe(404);
  });

  it('expires', async () => {
    const { id } = await share(await newIdentity());
    vi.useFakeTimers({ now: Date.now() + 3_600_001, toFake: ['Date'] });
    expect((await collect(id)).status).toBe(404);
    vi.useRealTimers();
  });

  it('refuses what is too large, empty or out of range', async () => {
    const who = await newIdentity();
    expect((await share(who, { bytes: new Uint8Array(LIMITS.maxLinkBytes + 1) })).status).toBe(413);
    expect((await share(who, { bytes: new Uint8Array(0) })).status).toBe(400);
    expect((await share(who, { hours: 9999 })).status).toBe(400);
    expect((await share(who, { downloads: 0 })).status).toBe(400);
    expect((await share(who, { proof: 'short' })).status).toBe(400);
  });
});

describe('memory', () => {
  it('stays within its limits and frees what expired', () => {
    let now = 0;
    const m = new MemoryRooms({ now: () => now, limits: { maxTotalBytes: 3000, maxEntries: 2 } });
    const put = (key, size) => m.update(key, 1000, () => ({ state: { data: 'x'.repeat(size) } }));
    put('a', 1000);
    expect(() => put('b', 2000)).toThrow(/full/);
    put('b', 10);
    expect(() => put('c', 1)).toThrow(/full/);
    now = 1000;
    put('c', 2000);
    expect([...m.entries.keys()]).toEqual(['c']);
    m.update('c', 1000, () => ({ state: null }));
    expect(m.bytes).toBe(0);
  });
});
