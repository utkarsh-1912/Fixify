import { describe, expect, it } from 'vitest';
import { BLOCK, TransferSession } from '@/lib/fixdrop/transfer';

/** Two ends of an ordered channel. `stop()` cuts it; `tamper` may change a message on its way. */
function pair({ tamper = (d) => d } = {}) {
  const make = () => ({ readyState: 'open', bufferedAmount: 0 });
  const [a, b] = [make(), make()];
  const wire = (from, to) => {
    from.send = (data) => {
      const copy = typeof data === 'string' ? data : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
      from.bufferedAmount += copy.length || copy.byteLength;
      setTimeout(() => {
        from.bufferedAmount -= copy.length || copy.byteLength;
        if (from.bufferedAmount < 1000) from.onbufferedamountlow?.();
        if (to.readyState === 'open') to.onmessage?.({ data: tamper(copy) });
      });
    };
  };
  wire(a, b);
  wire(b, a);
  return { a, b, stop: () => { a.readyState = 'closed'; b.readyState = 'closed'; } };
}
const until = async (test) => {
  for (let i = 0; i < 2000 && !test(); i++) await new Promise((r) => setTimeout(r, 3));
  expect(test()).toBeTruthy();
};
const data = (size, seed = 7) => new Uint8Array(size).map((_, i) => (i * seed) >> 2);
const sessions = () => [new TransferSession(), new TransferSession()];
const connect = (from, to, options) => {
  const p = pair(options);
  from.attach(p.a);
  to.attach(p.b);
  return p;
};
const same = async (blob, bytes) => expect(Buffer.compare(Buffer.from(await blob.arrayBuffer()), Buffer.from(bytes))).toBe(0);
const first = (s) => [...s.received.values()][0];

describe('direct transfer', () => {
  it('sends nothing until accepted, then delivers and agrees on the fingerprint', async () => {
    const [s, r] = sessions();
    connect(s, r);
    const bytes = data(3 * BLOCK + 123);
    const out = s.send(new File([bytes], 'cap.pcap'));
    await until(() => r.received.size);
    await new Promise((ok) => setTimeout(ok, 30));
    expect(first(r)).toMatchObject({ state: 'waiting', bytes: 0, name: 'cap.pcap' });
    r.accept(first(r));
    await until(() => out.state === 'done');
    expect(first(r).fingerprint).toBe(out.fingerprint);
    await same(first(r).blob, bytes);
  });

  it('moves several files at once, both ways, including an empty one', async () => {
    const [s, r] = sessions();
    r.onOffer = (t) => r.accept(t);
    s.onOffer = (t) => s.accept(t);
    connect(s, r);
    const bodies = [data(2 * BLOCK, 3), data(BLOCK + 1, 5), new Uint8Array(0)];
    const outs = bodies.map((b, i) => s.send(new File([b], `f${i}`)));
    const back = r.send(new File([data(1000)], 'reply'));
    await until(() => [...outs, back].every((t) => t.state === 'done'));
    await Promise.all([...r.received.values()].map((t, i) => same(t.blob, bodies[i])));
  });

  it('continues from the last good block after the connection drops', async () => {
    const [s, r] = sessions();
    r.onOffer = (t) => r.accept(t);
    const line = connect(s, r);
    const bytes = data(20 * BLOCK);
    const out = s.send(new File([bytes], 'big'));
    await until(() => first(r)?.hashes.length >= 3);
    line.stop();
    s.detach();
    r.detach();
    await new Promise((ok) => setTimeout(ok, 50));
    expect(first(r).state).toBe('moving'); // never "done" with part of the file
    const kept = first(r).hashes.length;
    expect(kept).toBeLessThan(20);
    let blocks = 0;
    connect(s, r, { tamper: (d) => { if (typeof d === 'string' && d.includes('"block"')) blocks++; return d; } });
    await until(() => out.state === 'done');
    expect(blocks).toBe(20 - kept);
    await same(first(r).blob, bytes);
  });

  it('discards a file that was changed on the way', async () => {
    const [s, r] = sessions();
    r.onOffer = (t) => r.accept(t);
    connect(s, r, { tamper: (d) => { if (typeof d !== 'string') new Uint8Array(d)[50] ^= 1; return d; } });
    const out = s.send(new File([data(5000)], 'x'));
    await until(() => out.state === 'failed');
    expect(first(r)).toMatchObject({ state: 'failed', blobs: null });
    expect(first(r).blob).toBeUndefined();
  });

  it('pauses, resumes, cancels and declines', async () => {
    const [s, r] = sessions();
    connect(s, r);
    const out = s.send(new File([data(12 * BLOCK)], 'p'));
    await until(() => r.received.size);
    r.accept(first(r));
    r.pause(first(r));
    await until(() => out.paused);
    const at = first(r).hashes.length;
    await new Promise((ok) => setTimeout(ok, 60));
    expect(first(r).hashes.length).toBeLessThanOrEqual(at + 2);
    s.pause(out, false);
    await until(() => out.state === 'done');

    const second = s.send(new File([data(9 * BLOCK)], 'c'));
    await until(() => r.received.size === 2);
    s.cancel(second);
    await until(() => [...r.received.values()][1].state === 'cancelled');
    const third = s.send(new File(['x'], 'd'));
    await until(() => r.received.size === 3);
    r.decline([...r.received.values()][2]);
    await until(() => third.state === 'declined');
  });

  it('ignores nonsense from the other side', async () => {
    const [s, r] = sessions();
    const { a } = connect(s, r);
    a.send('not json');
    a.send('{"t":"offer","id":1,"name":"x","size":-5}');
    a.send('{"t":"offer","id":2,"name":"x","size":1e18}');
    a.send('{"t":"block","id":9,"n":0}');
    a.send(new Uint8Array(3));
    a.send('{"t":"offer","id":3,"name":"../ok.txt","size":1}');
    await until(() => r.received.size);
    expect([...r.received.values()].map((t) => t.name)).toEqual(['ok.txt']);
  });
});
