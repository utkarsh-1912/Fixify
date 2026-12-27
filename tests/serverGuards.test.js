import { expect, it } from 'vitest';
import { RateLimiter } from '@/lib/serverGuards';

it('blocks after the limit and recovers after the window', () => {
  let now = 0;
  const r = new RateLimiter({ limit: 2, windowMs: 1000, now: () => now });
  expect([r.allow('a'), r.allow('a'), r.allow('a'), r.allow('b')]).toEqual([true, true, false, true]);
  now = 1000;
  expect(r.allow('a')).toBe(true);
});
