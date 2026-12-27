import { randomBytes } from 'node:crypto';
import { LIMITS, StoreError, collectLink, createLink, deleteLink, describeLink, isLink, linkStatus } from '@/lib/fixdropStore';
import { answer, caller, readBytes, update } from '@/lib/fixdropServer';
import { rateLimit } from '@/lib/serverGuards';
import { usesSharedRooms } from '@/lib/sharedRooms';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const params = (request) => new URL(request.url).searchParams;
const change = (request, work) => {
  const id = params(request).get('id');
  if (!isLink(id)) throw new StoreError('The link is malformed.');
  const now = Date.now();
  return update(`link:${id}`, 3_600_000, (state) => {
    const done = work(state, now);
    return { ...done, ttlMs: Math.max(1, (done.state?.expires ?? now) - now) };
  });
};

/** What a link holds, without using a download; `mine=1` tells its maker how often it was collected. */
export async function GET(request) {
  return rateLimit(request, 'fixdrop-link', { limit: 120 }) || answer(() => {
    if (params(request).get('mine')) {
      const me = caller(request);
      return change(request, (state, now) => linkStatus(state, me, now));
    }
    return change(request, describeLink);
  });
}

/** Stores a sealed bundle. */
export async function PUT(request) {
  return rateLimit(request, 'fixdrop-link-new', { limit: 20 }) || answer(async () => {
    const q = params(request);
    const max = usesSharedRooms() ? 4 * 1024 * 1024 : LIMITS.maxLinkBytes;
    if (Number(request.headers.get('content-length')) > max) throw new StoreError('That is too large for a link. Use a direct transfer.', 413);
    const owner = caller(request);
    const body = await readBytes(request, max);
    const id = randomBytes(16).toString('base64url');
    const state = createLink({
      data: body.toString('base64'), bytes: body.length, proof: request.headers.get('x-fixdrop-proof'), owner,
      passcode: q.get('passcode') === '1', hours: Number(q.get('hours')), downloads: Number(q.get('downloads')),
    }, Date.now());
    await update(`link:${id}`, state.expires - Date.now(), () => ({ state, result: {} }));
    return { id, expires: state.expires };
  });
}

/** Collects the bundle. The proof shows the caller holds the link and its passcode; the key itself never comes here. */
export async function POST(request) {
  return rateLimit(request, 'fixdrop-link', { limit: 120 }) || answer(async () => {
    const proof = request.headers.get('x-fixdrop-proof') || '';
    const got = await change(request, (state, now) => collectLink(state, proof, now));
    if (got.denied) throw new StoreError(got.triesLeft > 0 ? `The passcode or link is wrong. ${got.triesLeft} tries left.` : 'This link was locked after too many wrong passcodes.', 403);
    return new Response(Buffer.from(got.data, 'base64'), { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' } });
  });
}

export async function DELETE(request) {
  return rateLimit(request, 'fixdrop-link', { limit: 120 }) || answer(() => {
    const me = caller(request);
    return change(request, (state, now) => deleteLink(state, me, now));
  });
}
