// Moves files over one ordered, reliable channel (a WebRTC data channel, or anything shaped like one).
//
// A file travels as 1 MB blocks, each split into frames. The receiver checks every block's SHA-256 before keeping it,
// so after a lost connection the sender continues from the last good block. A transfer counts as done only when the
// receiver has every block and the fingerprint of all of them matches the sender's.

import { cleanName, sha256, toB64Url } from './crypto';

export const BLOCK = 1024 * 1024;
const FRAME = 64 * 1024 - 8;
const WINDOW = 8; // blocks sent ahead of the receiver's confirmations
const BUFFER = 1024 * 1024;
export const MAX_FILE = 4 * 1024 * 1024 * 1024;
const FINAL = new Set(['done', 'cancelled', 'failed', 'declined']);
export const isFinal = (t) => FINAL.has(t.state);

const join = (hashes) => {
  const out = new Uint8Array(hashes.length * 32);
  hashes.forEach((h, i) => out.set(h, i * 32));
  return out;
};

export class TransferSession {
  /** `onChange()` runs whenever a transfer changes; `onEnd(transfer)` once when it ends. */
  constructor({ onChange = () => {}, onEnd = () => {} } = {}) {
    Object.assign(this, { onChange, onEnd, channel: null, sent: new Map(), received: new Map(), last: 0 });
  }

  list() {
    return [...this.sent.values(), ...this.received.values()];
  }

  get busy() {
    return this.list().some((t) => !isFinal(t));
  }

  /** Uses a channel that is open now, continuing whatever an earlier one left unfinished. */
  attach(channel) {
    this.channel = channel;
    channel.binaryType = 'arraybuffer';
    channel.bufferedAmountLowThreshold = BUFFER / 4;
    channel.onbufferedamountlow = () => this.drain?.();
    let chain = Promise.resolve();
    channel.onmessage = (e) => {
      chain = chain.then(() => this.channel === channel && this.#receive(e.data)).catch((err) => console.warn('FixDrop message ignored', err));
    };
    for (const t of this.received.values()) t.frames = null;
    for (const t of this.sent.values()) if (!isFinal(t)) this.#offer(t);
    this.onChange();
  }

  detach() {
    this.channel = null;
    this.drain?.();
    for (const t of this.sent.values()) this.#wake(t);
    this.onChange();
  }

  send(file) {
    const id = ++this.last;
    const t = { id, dir: 'out', name: file.name, size: file.size, kind: file.kind, file, state: 'waiting', bytes: 0, hashes: [], paused: false, at: Date.now() };
    this.sent.set(id, t);
    this.#offer(t);
    this.onChange();
    return t;
  }

  accept(t) {
    if (t.dir !== 'in' || t.state !== 'waiting') return;
    this.#set(t, { state: 'moving', started: Date.now() });
    this.#say({ t: 'accept', id: t.id, from: t.hashes.length });
  }

  decline(t) {
    if (t.dir !== 'in' || t.state !== 'waiting') return;
    this.#say({ t: 'decline', id: t.id });
    this.#set(t, { state: 'declined' });
  }

  cancel(t) {
    if (isFinal(t)) return;
    this.#say({ t: 'cancel', id: t.id, mine: t.dir === 'out' });
    this.#set(t, { state: 'cancelled' });
  }

  pause(t, paused = true) {
    if (isFinal(t)) return;
    this.#say({ t: 'pause', id: t.id, mine: t.dir === 'out', paused });
    this.#set(t, { paused });
  }

  /** The other device is gone for good. */
  close(reason) {
    for (const t of this.list()) if (!isFinal(t)) this.#set(t, { state: 'failed', reason });
    this.detach();
  }

  #offer(t) {
    this.#say({ t: 'offer', id: t.id, name: t.name, size: t.size, kind: t.kind });
  }

  #say(message) {
    if (this.channel?.readyState === 'open') this.channel.send(JSON.stringify(message));
  }

  #wake(t) {
    t.wake?.();
    t.wake = null;
  }

  #set(t, patch) {
    const ended = isFinal(t);
    Object.assign(t, patch);
    if (isFinal(t)) {
      t.frames = null;
      if (t.state !== 'done') t.blobs = null;
      t.file = null;
    }
    this.#wake(t);
    if (!ended && isFinal(t)) this.onEnd(t);
    this.onChange();
  }

  async #receive(data) {
    if (typeof data !== 'string') return this.#frame(data);
    const m = JSON.parse(data);
    if (m.t === 'offer') return this.#offered(m);
    // `mine` means the speaker owns the transfer, so for us it is one we receive.
    const t = m.t === 'block' || m.t === 'end' || m.mine ? this.received.get(m.id) : this.sent.get(m.id);
    if (!t || isFinal(t)) return undefined;
    switch (m.t) {
      case 'accept': return this.#start(t, m.from);
      case 'decline': return this.#set(t, { state: 'declined' });
      case 'cancel': return this.#set(t, { state: 'cancelled' });
      case 'pause': return this.#set(t, { paused: Boolean(m.paused) });
      case 'failed': return this.#set(t, { state: 'failed', reason: 'The other device could not save it.' });
      case 'ack': return this.#set(t, { acked: m.n, bytes: Math.min(t.size, m.n * BLOCK) });
      case 'received':
        return t.root && m.root === t.root ? this.#set(t, { state: 'done', bytes: t.size, fingerprint: t.root }) : undefined;
      case 'block': return this.#block(t, m);
      case 'end': return this.#finish(t, m);
      default: return undefined;
    }
  }

  // ── Sending ────────────────────────────────────────────────────────────────

  #start(t, from) {
    if (t.dir !== 'out' || !Number.isInteger(from) || from < 0 || from > Math.ceil(t.size / BLOCK) || from > t.hashes.length) return;
    const run = (t.run || 0) + 1;
    t.run = run;
    this.#set(t, { state: 'moving', acked: from, bytes: Math.min(t.size, from * BLOCK), startBytes: from * BLOCK, started: Date.now() });
    this.#pump(t, run, from, this.channel).catch(() => {
      if (t.run !== run || isFinal(t) || !this.channel) return;
      this.#say({ t: 'cancel', id: t.id, mine: true });
      this.#set(t, { state: 'failed', reason: 'The file could not be read. It may have been moved or changed.' });
    });
  }

  async #pump(t, run, from, channel) {
    const live = () => t.run === run && this.channel === channel && channel.readyState === 'open' && t.state === 'moving';
    const count = Math.ceil(t.size / BLOCK);
    for (let n = from; n < count; n++) {
      while (live() && (t.paused || n - t.acked >= WINDOW)) await new Promise((r) => { t.wake = r; });
      if (!live()) return;
      const block = new Uint8Array(await t.file.slice(n * BLOCK, (n + 1) * BLOCK).arrayBuffer());
      const hash = await sha256(block);
      for (let at = 0; at < block.length; at += FRAME) {
        while (live() && channel.bufferedAmount > BUFFER) await this.#drained();
        if (!live()) return;
        const part = block.subarray(at, at + FRAME);
        const frame = new Uint8Array(8 + part.length);
        const view = new DataView(frame.buffer);
        view.setUint32(0, t.id);
        view.setUint32(4, n);
        frame.set(part, 8);
        channel.send(frame);
      }
      if (!live()) return;
      t.hashes[n] = hash;
      this.#say({ t: 'block', id: t.id, n, hash: toB64Url(hash) });
    }
    if (!live()) return;
    t.root = toB64Url(await sha256(join(t.hashes)));
    this.#say({ t: 'end', id: t.id, root: t.root });
  }

  #drained() {
    this.draining ??= new Promise((r) => {
      this.drain = () => { this.draining = null; this.drain = null; r(); };
    });
    return this.draining;
  }

  // ── Receiving ──────────────────────────────────────────────────────────────

  #offered({ id, name, size, kind }) {
    const known = this.received.get(id);
    if (known) {
      if (known.state === 'moving') this.#say({ t: 'accept', id, from: known.hashes.length });
      else if (known.state === 'done') this.#say({ t: 'received', id, root: known.fingerprint });
      else if (known.state !== 'waiting') this.#say({ t: known.state === 'declined' ? 'decline' : 'cancel', id });
      return;
    }
    if (!Number.isInteger(id) || this.received.size >= 1000) return;
    if (!Number.isSafeInteger(size) || size < 0 || size > MAX_FILE) {
      this.#say({ t: 'decline', id });
      return;
    }
    this.received.set(id, { id, dir: 'in', name: cleanName(name), size, kind: kind === 'text' ? 'text' : 'file', state: 'waiting', bytes: 0, hashes: [], blobs: [], paused: false, at: Date.now() });
    this.onChange();
    this.onOffer?.(this.received.get(id));
  }

  #frame(data) {
    if (data.byteLength < 9) return;
    const view = new DataView(data);
    const t = this.received.get(view.getUint32(0));
    if (!t || t.state !== 'moving' || view.getUint32(4) !== t.hashes.length) return;
    t.frames ??= { size: 0, parts: [] };
    t.frames.parts.push(new Uint8Array(data, 8));
    t.frames.size += data.byteLength - 8;
    if (t.frames.size > BLOCK) this.#reject(t);
  }

  async #block(t, { n, hash }) {
    if (t.state !== 'moving' || n !== t.hashes.length) return;
    const block = new Blob(t.frames?.parts || []);
    t.frames = null;
    const real = await sha256(await block.arrayBuffer());
    if (isFinal(t)) return;
    if (block.size !== Math.min(BLOCK, t.size - n * BLOCK) || toB64Url(real) !== hash) return this.#reject(t);
    t.hashes.push(real);
    t.blobs.push(block); // a Blob per block lets the browser keep large files on disk
    this.#say({ t: 'ack', id: t.id, n: t.hashes.length });
    this.#set(t, { bytes: Math.min(t.size, t.hashes.length * BLOCK) });
  }

  async #finish(t, { root }) {
    if (t.state !== 'moving') return;
    const real = toB64Url(await sha256(join(t.hashes)));
    if (isFinal(t)) return;
    if (t.hashes.length !== Math.ceil(t.size / BLOCK) || real !== root) return this.#reject(t);
    this.#say({ t: 'received', id: t.id, root });
    this.#set(t, { state: 'done', fingerprint: root, blob: new Blob(t.blobs), blobs: null });
  }

  #reject(t) {
    this.#say({ t: 'failed', id: t.id });
    this.#set(t, { state: 'failed', reason: 'It did not match the original, so it was discarded.' });
  }
}
