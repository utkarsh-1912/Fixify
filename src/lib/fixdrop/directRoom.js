// A private room between devices. One device opens it and shares the code; it approves every device that joins,
// and files go straight between the two browsers over WebRTC. The server only passes on sealed connection messages.

import { newCode, newIdentity, open, roomKeys, seal } from './crypto';
import { TransferSession } from './transfer';

const API = '/api/fixdrop';
const GIVE_UP_MS = 30_000;

export async function api(path, { secret, ...options } = {}) {
  const res = await fetch(path, { ...options, cache: 'no-store', headers: { ...options.headers, ...(secret && { 'X-FixDrop-Secret': secret }) } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error || `The server answered ${res.status}.`), { status: res.status });
  return body;
}

/** Waits until the connection knows its own addresses, so one message each way is enough. */
const gathered = (pc) => new Promise((resolve) => {
  if (pc.iceGatheringState === 'complete') resolve();
  const timer = setTimeout(resolve, 2500);
  pc.addEventListener('icegatheringstatechange', () => {
    if (pc.iceGatheringState === 'complete') { clearTimeout(timer); resolve(); }
  });
});

export class DirectRoom {
  /** `onChange()` runs after any change; `onEnd(transfer, peer)` when a transfer ends. */
  constructor({ name, onChange, onEnd, onOffer }) {
    Object.assign(this, { name, onChange, onEnd, onOffer, role: null, status: 'idle', code: '', error: '', check: '', peers: new Map(), shared: [] });
  }

  async open() {
    await this.#begin('host', newCode());
    await this.#post({ action: 'open' });
    this.#set({ status: 'open' });
    this.#poll();
  }

  async join(code) {
    await this.#begin('guest', code);
    this.check = String(crypto.getRandomValues(new Uint16Array(1))[0] % 10000).padStart(4, '0');
    this.asked = Date.now();
    await this.#knock();
    this.#set({ status: 'asking' });
    this.#poll();
  }

  async #begin(role, code) {
    this.#set({ role, code, status: 'starting', error: '' });
    const [{ iceServers }, keys, me] = await Promise.all([api(API), roomKeys(code), newIdentity()]);
    Object.assign(this, { iceServers, ...keys, me });
  }

  // ── Devices ────────────────────────────────────────────────────────────────

  approve(peer) {
    peer.approved = true;
    this.#connect(peer);
  }

  async remove(peer) {
    this.peers.delete(peer.address);
    this.blocked = (this.blocked || new Set()).add(peer.address);
    this.#drop(peer, 'The device was removed.');
    this.onChange();
    await this.#mail(peer.address, { k: 'no' }).catch(() => {});
  }

  /** Offers files to every connected device, and to any that connects while the room is open. */
  share(files) {
    this.shared.push(...files);
    this.connected.forEach((peer) => this.#catchUp(peer));
    this.onChange();
  }

  /** Devices that join later are no longer offered this file. Offers already made stay. */
  unshare(file) {
    this.shared = this.shared.filter((f) => f !== file);
    this.onChange();
  }

  #catchUp(peer) {
    peer.offered ??= new Set();
    for (const file of this.shared) {
      if (peer.offered.has(file) || file.from === peer.address) continue;
      peer.offered.add(file);
      peer.session.send(file);
    }
  }

  /** Ends the room for everyone, or leaves it. */
  close(status = 'idle', error = '') {
    if (this.status === 'idle') return;
    clearTimeout(this.timer);
    const wasHost = this.role === 'host';
    for (const peer of this.peers.values()) {
      if (peer.channel?.readyState === 'open') peer.channel.send('{"t":"bye"}');
      this.#drop(peer, 'The room was closed.');
    }
    this.closed = true;
    this.shared = [];
    this.#set({ status, error });
    if (wasHost && this.room) api(`${API}?room=${this.room}`, { method: 'DELETE', secret: this.me.secret, keepalive: true }).catch(() => {});
  }

  get connected() {
    return [...this.peers.values()].filter((p) => p.state === 'connected');
  }

  get busy() {
    return [...this.peers.values()].some((p) => p.session.busy);
  }

  // ── Messages through the server ────────────────────────────────────────────

  #post(body) {
    return api(API, { method: 'POST', secret: this.me.secret, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ room: this.room, ...body }) });
  }

  async #mail(to, message) {
    return this.#post({ action: 'send', to, data: await seal(this.key, message, `${this.room}|${this.me.address}|${to}`) });
  }

  #knock() {
    this.knocked = Date.now();
    return this.#mail('host', { k: 'hello', name: this.name, check: this.check });
  }

  async #poll() {
    if (this.closed) return;
    try {
      const { mail } = await api(`${API}?room=${this.room}`, { secret: this.me.secret });
      for (const m of mail) {
        for (const to of [this.me.address, 'host']) {
          const message = await open(this.key, m.data, `${this.room}|${m.from}|${to}`).catch(() => null);
          if (message) { await this.#handle(m.from, message); break; }
        }
      }
      if (this.closed) return; // a message may have ended the room
      // A device that is not connected asks again, which also reconnects it after a lost connection.
      if (this.role === 'guest' && !this.closed && !this.connected.length && Date.now() - this.knocked > 6000) await this.#knock();
      this.lost = 0;
    } catch (e) {
      if (this.closed) return;
      if (e.status === 404) return void this.close('ended', 'The room has ended.');
      if ((this.lost = (this.lost || 0) + 1) === 5) this.#set({ error: 'The server cannot be reached. Transfers already running continue.' });
    }
    if (!this.lost && this.error) this.#set({ error: '' });
    const quiet = this.role === 'guest' && this.connected.length;
    if (!this.closed) this.timer = setTimeout(() => this.#poll(), quiet ? 4000 : 1200);
  }

  async #handle(from, m) {
    if (this.closed || this.blocked?.has(from)) return;
    if (this.role === 'host' && m.k === 'hello') {
      let peer = this.peers.get(from);
      if (!peer) {
        if (this.peers.size >= 10) return;
        peer = this.#newPeer(from, String(m.name || 'Unknown device').slice(0, 40), String(m.check || '').slice(0, 4));
      } else if (peer.approved && peer.state !== 'connected' && Date.now() - peer.tried > 8000) this.#connect(peer);
      this.onChange();
    } else if (this.role === 'host' && m.k === 'answer') {
      const peer = this.peers.get(from);
      if (peer?.approved && peer.attempt === m.n && peer.pc.signalingState === 'have-local-offer') await peer.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp });
    } else if (this.role === 'guest' && m.k === 'offer') {
      const peer = this.peers.get(from) || (this.peers.size ? null : this.#newPeer(from, String(m.name).slice(0, 40), ''));
      if (peer) await this.#respond(peer, m);
    } else if (this.role === 'guest' && m.k === 'no') this.close('refused', 'The other device did not let you in.');
  }

  #newPeer(address, name, check) {
    const peer = { address, name, check, state: 'waiting', approved: this.role === 'guest' };
    peer.session = new TransferSession({ onChange: this.onChange, onEnd: (t) => this.onEnd(t, peer) });
    peer.session.onOffer = (t) => this.onOffer?.(t, peer);
    this.peers.set(address, peer);
    return peer;
  }

  // ── Direct connections ─────────────────────────────────────────────────────

  #fresh(peer) {
    peer.pc?.close();
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    Object.assign(peer, { pc, channel: null, state: 'connecting', tried: Date.now() });
    peer.since ??= Date.now();
    pc.onconnectionstatechange = () => {
      if (peer.pc !== pc) return;
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.#lost(peer);
      if (pc.connectionState === 'disconnected') setTimeout(() => peer.pc === pc && pc.connectionState === 'disconnected' && this.#lost(peer), 5000);
    };
    setTimeout(() => {
      if (peer.pc === pc && peer.state === 'connecting' && !this.closed) this.onChange();
    }, GIVE_UP_MS);
    this.onChange();
    return pc;
  }

  /** True when a direct connection has been tried long enough to suggest another way. */
  stuck(peer) {
    return peer.state !== 'connected' && peer.since && Date.now() - peer.since >= GIVE_UP_MS;
  }

  #use(peer, pc, channel) {
    channel.binaryType = 'arraybuffer';
    const ready = () => {
      if (peer.pc !== pc) return;
      Object.assign(peer, { channel, state: 'connected', since: null });
      peer.session.attach(channel);
      const receive = channel.onmessage;
      channel.onmessage = (e) => (e.data === '{"t":"bye"}' ? this.#left(peer) : receive(e));
      if (this.role === 'guest') this.#set({ status: 'open' });
      this.#catchUp(peer);
      this.onChange();
    };
    channel.onclose = () => peer.pc === pc && this.#lost(peer);
    if (channel.readyState === 'open') ready();
    else channel.onopen = ready;
  }

  async #connect(peer) {
    const pc = this.#fresh(peer);
    peer.attempt = (peer.attempt || 0) + 1;
    const n = peer.attempt;
    this.#use(peer, pc, pc.createDataChannel('fixdrop'));
    try {
      await pc.setLocalDescription(await pc.createOffer());
      await gathered(pc);
      if (peer.pc === pc) await this.#mail(peer.address, { k: 'offer', n, name: this.name, sdp: pc.localDescription.sdp });
    } catch (e) {
      console.warn('FixDrop could not start a connection', e);
      if (peer.pc === pc) this.#lost(peer);
    }
  }

  async #respond(peer, { n, sdp }) {
    const pc = this.#fresh(peer);
    pc.ondatachannel = (e) => this.#use(peer, pc, e.channel);
    await pc.setRemoteDescription({ type: 'offer', sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await gathered(pc);
    if (peer.pc === pc) await this.#mail(peer.address, { k: 'answer', n, sdp: pc.localDescription.sdp });
  }

  #lost(peer) {
    if (this.closed || peer.state === 'lost') return;
    peer.pc?.close();
    Object.assign(peer, { state: 'lost', tried: 0 });
    peer.since ??= Date.now();
    peer.session.detach();
    this.onChange();
  }

  #left(peer) {
    if (this.role === 'guest') return this.close('ended', 'The other device closed the room.');
    this.peers.delete(peer.address);
    this.#drop(peer, 'The other device left.');
    return this.onChange();
  }

  #drop(peer, reason) {
    const { pc } = peer;
    peer.pc = null;
    peer.session.close(reason);
    setTimeout(() => pc?.close(), 300); // lets the goodbye go out first
  }

  #set(patch) {
    Object.assign(this, patch);
    this.onChange();
  }
}
