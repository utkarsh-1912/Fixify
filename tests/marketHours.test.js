import { describe, expect, it } from 'vitest';
import { MARKETS, formatCountdown, formatHourDecimal, getMarketStatus } from '@/lib/marketHours';

const market = (id) => MARKETS.find((m) => m.id === id);
const at = (id, iso) => getMarketStatus(market(id), new Date(iso));

describe('exchange status', () => {
  // Tokyo keeps the same offset all year, so these do not depend on the day the tests run.
  it('is open during the regular session and says when it closes', () => {
    const open = at('tse', '2026-11-11T01:00:00Z'); // Wednesday 10:00 in Tokyo
    expect(open.status).toBe('regular');
    expect(open.nextEventLabel).toBe('Closes in');
  });
  it('is closed at night, at weekends and on holidays', () => {
    expect(at('tse', '2026-11-11T14:00:00Z').status).toBe('closed');
    expect(at('tse', '2026-11-14T01:00:00Z').status).toBe('weekend');
    expect(at('tse', '2026-01-01T01:00:00Z')).toMatchObject({ status: 'holiday', holidayName: "New Year's Day" });
  });
  it('formats times', () => {
    expect([formatCountdown(135), formatCountdown(5), formatCountdown(Infinity)]).toEqual(['2h 15m', '5m', '—']);
    expect(formatHourDecimal(9.5)).toBe('09:30');
  });
});
