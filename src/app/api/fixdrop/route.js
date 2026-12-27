import { LIMITS, StoreError, closeRoom, isRoom, openRoom, sendMail, takeMail } from '@/lib/fixdropStore';
import { answer, caller, update } from '@/lib/fixdropServer';
import { rateLimit, readJson } from '@/lib/serverGuards';
import { usesSharedRooms } from '@/lib/sharedRooms';

export const dynamic = 'force-dynamic';

const guard = (request) => rateLimit(request, 'fixdrop', { limit: 900 });
const roomKey = (room) => {
  if (!isRoom(room)) throw new StoreError('The room is malformed.');
  return `room:${room}`;
};

const DEFAULT_ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.services.mozilla.com'] }];
function iceServers() {
  try {
    return process.env.FIXDROP_ICE_SERVERS ? JSON.parse(process.env.FIXDROP_ICE_SERVERS) : DEFAULT_ICE;
  } catch {
    console.error('FIXDROP_ICE_SERVERS is not valid JSON; using the defaults.');
    return DEFAULT_ICE;
  }
}

/** Without a room: the settings a browser needs. With one: the messages waiting for the caller. */
export async function GET(request) {
  return guard(request) || answer(() => {
    const room = new URL(request.url).searchParams.get('room');
    if (!room) return { iceServers: iceServers(), maxLinkBytes: usesSharedRooms() ? 4 * 1024 * 1024 : LIMITS.maxLinkBytes };
    const me = caller(request);
    return update(roomKey(room), LIMITS.roomTtlMs, (state) => takeMail(state, me, Date.now()));
  });
}

export async function POST(request) {
  return guard(request) || answer(async () => {
    const body = await readJson(request, LIMITS.maxMailBytes + 1024);
    const me = caller(request);
    const change = body?.action === 'open' ? (state) => openRoom(state, me) : body?.action === 'send' ? (state) => sendMail(state, me, body) : null;
    if (!change) throw new StoreError('Unknown action.');
    return update(roomKey(body.room), LIMITS.roomTtlMs, change);
  });
}

export async function DELETE(request) {
  return guard(request) || answer(() => {
    const me = caller(request);
    return update(roomKey(new URL(request.url).searchParams.get('room')), LIMITS.roomTtlMs, (state) => closeRoom(state, me));
  });
}
