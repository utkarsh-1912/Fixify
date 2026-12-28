import { describe, expect, it } from 'vitest';
import { MARKETS, formatCountdown, formatHourDecimal, getMarketHolidays, getMarketStatus, upcomingHolidays } from '@/lib/marketHours';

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
  it('has 2027 holidays for every exchange, all on days it would trade', () => {
    for (const m of MARKETS) {
      const dates = Object.keys(getMarketHolidays(m.id, 2027));
      expect(dates.length, m.id).toBeGreaterThan(0);
      for (const d of dates) {
        const date = new Date(`2027-${d}T00:00:00Z`);
        expect(date.toISOString().slice(5, 10), `${m.id} ${d}`).toBe(d);
        expect(m.weekendDays, `${m.id} ${d}`).not.toContain(date.getUTCDay());
      }
    }
  });
  it('uses the dates of the right year', () => {
    expect(at('nyse', '2027-07-05T15:00:00Z')).toMatchObject({ status: 'holiday', holidayName: 'Independence Day (observed)' });
    expect(at('tse', '2027-01-12T01:00:00Z').status).toBe('regular'); // a holiday in 2026 only
    expect(at('dfm', '2027-01-01T08:00:00Z').status).toBe('holiday');
    expect(at('dfm', '2027-01-03T08:00:00Z').status).toBe('weekend');
    expect(getMarketHolidays('nyse', 2028)).toEqual({});
  });
  it('lists the next holidays across the turn of the year', () => {
    expect(upcomingHolidays(market('nyse'), new Date('2026-12-28T12:00:00Z'), 2)).toEqual([{ date: '2027-01-01', name: "New Year's Day" }, { date: '2027-01-18', name: 'Martin Luther King Jr. Day' }]);
    expect(upcomingHolidays(market('lse'), new Date('2027-12-29T12:00:00Z'))).toEqual([]);
  });
  it('formats times', () => {
    expect([formatCountdown(135), formatCountdown(5), formatCountdown(Infinity)]).toEqual(['2h 15m', '5m', '—']);
    expect(formatHourDecimal(9.5)).toBe('09:30');
  });
});
