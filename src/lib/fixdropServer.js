// Shared by the FixDrop routes: where the state lives, who is calling, and how errors are answered.

import { createHash } from 'node:crypto';
import { LIMITS, MemoryRooms, StoreError } from './fixdropStore';
import { jsonError } from './serverGuards';
import { logError } from './serverLog';
import { updateSharedRoom, usesSharedRooms } from './sharedRooms';

// One store per server process; on globalThis so hot reloads and both routes share it.
const memory = () => (globalThis.__fixdropRooms ??= new MemoryRooms());

export const update = async (key, ttlMs, change) =>
  usesSharedRooms() ? updateSharedRoom(`fixdrop:${key}`, ttlMs, change) : memory().update(key, ttlMs, change);

/**
 * What this server can promise for links. They last as long as asked with shared storage, until a restart when one
 * process runs all the time, and only for minutes on Vercel, which stops idle processes and also refuses bodies over 4.5 MB.
 */
export const linkLimits = () => ({
  maxLinkBytes: usesSharedRooms() || process.env.VERCEL ? 4 * 1024 * 1024 : LIMITS.maxLinkBytes,
  linksLast: usesSharedRooms() ? 'asked' : process.env.VERCEL ? 'minutes' : 'restart',
});

const hash = (text) => createHash('sha256').update(text).digest('base64url');

/** The caller's address: the hash of the secret only that browser knows. Sent as a header so it stays out of URLs and logs. */
export function caller(request) {
  const secret = request.headers.get('x-fixdrop-secret') || '';
  if (secret.length < 40 || secret.length > 100) throw new StoreError('This device did not identify itself.', 401);
  return hash(secret);
}

/** The request body as bytes, giving up as soon as it passes `max`, whatever its length header says. */
export async function readBytes(request, max) {
  const parts = [];
  let size = 0;
  for await (const part of request.body || []) {
    size += part.length;
    if (size > max) throw new StoreError(`That is too large for a link (the limit is ${Math.floor(max / 1024 / 1024)} MB). Use a direct transfer.`, 413);
    parts.push(part);
  }
  return Buffer.concat(parts);
}

export async function answer(work) {
  try {
    const result = await work();
    return result instanceof Response ? result : Response.json({ success: true, ...result }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof StoreError) return jsonError(error.message, error.status);
    if (!error.status || error.status >= 500) logError('fixdrop', error);
    return jsonError(error.status ? error.message : 'Internal server error.', error.status || 500);
  }
}
