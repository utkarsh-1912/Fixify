import { NextResponse } from 'next/server';
import { logError } from '@/lib/serverLog';
import { redis, usesSharedRooms } from '@/lib/sharedRooms';

export const dynamic = 'force-dynamic';

/** For load balancers and uptime checks: 200 when requests can be served, 503 when room storage is down. */
export async function GET() {
  const storage = usesSharedRooms() ? 'redis' : 'memory';
  const reply = (status, code) => NextResponse.json({ status, storage }, { status: code, headers: { 'Cache-Control': 'no-store' } });
  try {
    if (storage === 'redis') await redis('PING');
    return reply('ok', 200);
  } catch (error) {
    logError('health', error);
    return reply('unavailable', 503);
  }
}
