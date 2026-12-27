// FixDrop encryption. Everything is sealed in the browser; the server only ever sees the output.
//
// Rooms: the code people share is stretched with PBKDF2 into a room id (which the server sees) and an
// AES-256-GCM key (which it does not), so the server cannot read or alter how two devices connect.
// Bundles: one format for secure links and .fixdrop files, sealed in 4 MB parts so large files need little memory.
//   "FXD1" | kind (0 link, 1 passphrase) | salt 16 | nonce prefix 7 | part…    each part = AES-GCM ciphertext + tag
//   nonce = prefix | part number (4 bytes) | 1 on the last part, so parts cannot be reordered, dropped or cut off.

import { PBKDF2_ITERATIONS } from '../chatCrypto';

const enc = new TextEncoder();
const dec = new TextDecoder();
const MAGIC = enc.encode('FXD1');
const HEAD = 28;
const PART = 4 * 1024 * 1024;
const TAG = 16;
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U, which are easy to misread
export const CODE_LENGTH = 10;

export const canEncrypt = () => Boolean(globalThis.crypto?.subtle);
const random = (n) => crypto.getRandomValues(new Uint8Array(n));

export const toB64Url = (bytes) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const fromB64Url = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export const sha256 = async (data) => new Uint8Array(await crypto.subtle.digest('SHA-256', data));

export const newCode = () => Array.from(random(CODE_LENGTH), (b) => ALPHABET[b & 31]).join('');
/** What was typed as a code, or '' if it cannot be one. */
export const readCode = (text) => {
  const code = String(text).toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return code.length === CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c)) ? code : '';
};
export const showCode = (code) => `${code.slice(0, 5)}-${code.slice(5)}`;

const pbkdf2 = async (text, salt, bytes, iterations) => {
  const material = await crypto.subtle.importKey('raw', enc.encode(text), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, bytes * 8));
};
const hkdf = async (secret, salt, info, bytes = 32) => {
  const material = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode(info) }, material, bytes * 8));
};
const aesKey = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function roomKeys(code, iterations = PBKDF2_ITERATIONS) {
  const bits = await pbkdf2(code, enc.encode('fixify-fixdrop-room-v1'), 64, iterations);
  return { room: toB64Url(bits.subarray(0, 16)), key: await aesKey(bits.slice(32)) };
}

/** A device's address in a room is the hash of a secret, so only that device can collect what is sent to it. */
export async function newIdentity() {
  const secret = toB64Url(random(32));
  return { secret, address: toB64Url(await sha256(enc.encode(secret))) };
}

/** `route` (room, sender and receiver) is bound in, so the server cannot redirect a message. */
export async function seal(key, value, route) {
  const iv = random(12);
  const box = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(route) }, key, enc.encode(JSON.stringify(value))));
  const out = new Uint8Array(12 + box.length);
  out.set(iv);
  out.set(box, 12);
  return toB64Url(out);
}
export async function open(key, text, route) {
  const bytes = fromB64Url(text);
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: enc.encode(route) }, key, bytes.subarray(12))));
}

export const newLinkSecret = () => toB64Url(random(32));
/** A link's secret and optional passcode give the bundle's key and the proof the server asks for before handing it out. */
export async function linkKeys(secret, passcode = '', iterations = PBKDF2_ITERATIONS) {
  const base = fromB64Url(secret);
  const extra = passcode ? await pbkdf2(passcode, base, 32, iterations) : new Uint8Array(0);
  const all = new Uint8Array(base.length + extra.length);
  all.set(base);
  all.set(extra, base.length);
  const none = new Uint8Array(0);
  return { proof: toB64Url(await hkdf(all, none, 'fixdrop-link-proof')), key: await hkdf(all, none, 'fixdrop-link-key') };
}

const bundleKey = async (lock, salt, iterations) =>
  aesKey(lock.key ? await hkdf(lock.key, salt, 'fixdrop-bundle') : await pbkdf2(lock.passphrase, salt, 32, iterations));
const partNonce = (prefix, n, last) => {
  const iv = new Uint8Array(12);
  iv.set(prefix);
  new DataView(iv.buffer).setUint32(7, n);
  iv[11] = last ? 1 : 0;
  return iv;
};

/** Seals files (File or named Blob) into one Blob. `lock` is { key } or { passphrase }. */
export async function sealBundle(files, lock, { onProgress, iterations = PBKDF2_ITERATIONS } = {}) {
  const list = enc.encode(JSON.stringify(files.map((f) => ({ name: f.name, size: f.size, type: f.type || '', kind: f.kind }))));
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, list.length);
  const plain = new Blob([length, list, ...files]);

  const head = new Uint8Array(HEAD);
  head.set(MAGIC);
  head[4] = lock.key ? 0 : 1;
  head.set(random(23), 5);
  const key = await bundleKey(lock, head.slice(5, 21), iterations);
  const parts = [head];
  const count = Math.ceil(plain.size / PART);
  for (let n = 0; n < count; n++) {
    const data = await plain.slice(n * PART, (n + 1) * PART).arrayBuffer();
    parts.push(new Blob([await crypto.subtle.encrypt({ name: 'AES-GCM', iv: partNonce(head.slice(21), n, n === count - 1), additionalData: head }, key, data)]));
    onProgress?.((n + 1) / count);
  }
  return new Blob(parts, { type: 'application/octet-stream' });
}

export async function openBundle(blob, lock, { onProgress, iterations = PBKDF2_ITERATIONS } = {}) {
  const head = new Uint8Array(await blob.slice(0, HEAD).arrayBuffer());
  if (head.length < HEAD || MAGIC.some((b, i) => head[i] !== b)) throw new Error('This is not a FixDrop file.');
  if ((head[4] === 0) !== Boolean(lock.key)) throw new Error('This file cannot be opened this way.');
  const key = await bundleKey(lock, head.slice(5, 21), iterations);
  const step = PART + TAG;
  const count = Math.ceil((blob.size - HEAD) / step);
  const parts = [];
  for (let n = 0; n < count; n++) {
    const data = await blob.slice(HEAD + n * step, HEAD + (n + 1) * step).arrayBuffer();
    try {
      parts.push(new Blob([await crypto.subtle.decrypt({ name: 'AES-GCM', iv: partNonce(head.slice(21), n, n === count - 1), additionalData: head }, key, data)]));
    } catch {
      throw new Error(n ? 'The file is damaged or incomplete.' : lock.key ? 'The link is damaged or the passcode is wrong.' : 'The passphrase is wrong or the file is damaged.');
    }
    onProgress?.((n + 1) / count);
  }
  if (!parts.length) throw new Error('The file is damaged or incomplete.');
  const plain = new Blob(parts);
  const listSize = new DataView(await plain.slice(0, 4).arrayBuffer()).getUint32(0);
  const list = JSON.parse(dec.decode(await plain.slice(4, 4 + listSize).arrayBuffer()));
  let at = 4 + listSize;
  return list.map((f) => {
    const data = plain.slice(at, (at += f.size));
    return { name: cleanName(f.name), size: f.size, kind: f.kind === 'text' ? 'text' : 'file', blob: data };
  });
}

/** A received name that is safe to save under. */
export const cleanName = (name) =>
  String(name ?? '').replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\\/:*?"<>|]+/g, '_').replace(/^[._ ]+/, '').slice(0, 200) || 'file';
